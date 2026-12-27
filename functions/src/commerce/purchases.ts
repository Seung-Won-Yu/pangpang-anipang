import { createPrivateKey, sign } from "node:crypto";
import { logger } from "firebase-functions";
import { GoogleAuth } from "google-auth-library";
import { sha256 } from "../core/crypto.js";
import { db, serverNow } from "../core/firebase.js";
import { limitRate, requireGoodStanding } from "../core/guards.js";
import { deny, env, text, type Input } from "../core/input.js";
import { updatePlayer } from "../core/players.js";
import { clampInt } from "../shared/player.js";
import { refresh } from "../shared/records.js";
import { grantProduct, SHOP } from "../shared/shop.js";

const NOT_READY = "결제가 아직 준비되지 않았어요.";
const NOT_FOUND = "결제를 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.";

/** 마켓이 확인해 준 거래 */
interface Deal {
  id: string;
  /** 한 번에 산 개수 */
  count: number;
  /** 지급했다고 마켓에 알린다 */
  settle?: () => Promise<unknown>;
}

/** Google Play에 이 구매가 끝난 것인지 묻는다. */
async function askGoogle(productId: string, token: string): Promise<Deal> {
  const app = env("GOOGLE_PLAY_PACKAGE_NAME");
  if (!app) return deny("failed-precondition", NOT_READY);
  const client = await new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  }).getClient();
  const [appPath, product, purchase] = [app, productId, token].map(encodeURIComponent);
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${appPath}/purchases/products/${product}/tokens/${purchase}`;
  const { data } = await client
    .request<{
      purchaseState?: number;
      purchaseType?: number;
      orderId?: string;
      quantity?: number;
    }>({ url })
    .catch(() => deny("unavailable", NOT_FOUND));
  if (data.purchaseState !== 0) return deny("failed-precondition", "아직 끝나지 않은 결제예요.");
  // 시험 구매는 시험 환경에서만 지급한다
  if (data.purchaseType === 0 && env("ALLOW_TEST_PURCHASES") !== "true")
    return deny("permission-denied", NOT_FOUND);
  return {
    id: data.orderId ?? sha256(token),
    count: Math.max(1, clampInt(data.quantity)),
    // 사흘 안에 알리지 않으면 Google이 돈을 돌려준다. 다 쓴 것으로 해야 다음 달에 또 살 수 있다
    settle: () => client.request({ url: `${url}:consume`, method: "POST" }),
  };
}

/** App Store 서버에 붙는 데 쓰는 서명한 표. 5분만 쓴다. */
function appleTicket(bundleId: string) {
  const [issuer, keyId, key] = [
    "APPLE_IAP_ISSUER_ID",
    "APPLE_IAP_KEY_ID",
    "APPLE_IAP_PRIVATE_KEY",
  ].map(env);
  if (!issuer || !keyId || !key || !bundleId) return deny("failed-precondition", NOT_READY);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = [
    encode({ alg: "ES256", kid: keyId, typ: "JWT" }),
    encode({ iss: issuer, iat: now, exp: now + 300, aud: "appstoreconnect-v1", bid: bundleId }),
  ].join(".");
  const signature = sign("sha256", Buffer.from(body), {
    key: createPrivateKey(key.replace(/\\n/g, "\n")),
    dsaEncoding: "ieee-p1363",
  });
  return `${body}.${signature.toString("base64url")}`;
}

/** App Store에 이 거래가 우리 앱의 것인지 묻는다. */
async function askApple(productId: string, transactionId: string): Promise<Deal> {
  const bundleId = env("APPLE_IAP_BUNDLE_ID");
  const headers = { Authorization: `Bearer ${appleTicket(bundleId)}` };
  const ask = (host: string) =>
    fetch(`https://${host}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, {
      headers,
    }).catch(() => null);
  let response = await ask("api.storekit.apple.com");
  // 앱 심사자는 출시할 앱에서 시험 결제를 한다. 실제 거래에 없을 때만 시험 거래에서 찾는다
  if (response?.status === 404 && env("ALLOW_TEST_PURCHASES") === "true")
    response = await ask("api.storekit-sandbox.apple.com");
  if (!response?.ok) return deny("unavailable", NOT_FOUND);
  const { signedTransactionInfo = "" } = (await response.json()) as {
    signedTransactionInfo?: string;
  };
  // Apple 서버에서 바로 받은 답이라 안의 내용만 읽는다
  const deal = JSON.parse(
    Buffer.from(signedTransactionInfo.split(".")[1] ?? "", "base64url").toString() || "{}",
  ) as Record<string, unknown>;
  if (deal.productId !== productId || deal.bundleId !== bundleId || deal.revocationDate)
    return deny("permission-denied", NOT_FOUND);
  return { id: String(deal.transactionId), count: Math.max(1, clampInt(deal.quantity)) };
}

/** 앱 마켓에 결제를 확인하고 상품을 넣어 준다. 거래 하나는 한 번만 지급한다. */
export async function verifyPurchase(uid: string, input: Input) {
  await requireGoodStanding(uid);
  await limitRate(uid, "purchase", 20, 60 * 60_000);
  const { platform } = input;
  const token = text(input.token, 4096);
  const item = SHOP.find(({ productId }) => productId && productId === input.productId);
  if (!item?.productId || token.length < 6 || (platform !== "google" && platform !== "apple"))
    return deny("invalid-argument", "살 수 없는 상품이에요.");
  const ask = platform === "google" ? askGoogle : askApple;
  const deal = await ask(item.productId, token);
  const receipt = db.doc(`purchases/${platform}_${sha256(deal.id)}`);

  const result = await updatePlayer(uid, async (saved, tx) => {
    const seen = await tx.get(receipt);
    if (seen.exists) {
      if (seen.data()?.uid !== uid)
        return deny("already-exists", "다른 계정에서 이미 받은 결제예요.");
      return [saved, { player: saved.player }];
    }
    // 달이 바뀐 뒤 첫 일이면 새 시즌부터 연다. 그러지 않으면 산 패스가 지난 시즌 것이 된다
    const { records, profile } = refresh(saved.player).player;
    let paid = profile;
    for (let i = 0; i < deal.count; i++) paid = grantProduct(paid, item, Date.now());
    const player = { records, profile: paid };
    tx.create(receipt, {
      uid,
      platform,
      transactionId: deal.id,
      productId: item.productId,
      count: deal.count,
      createdAt: serverNow(),
    });
    return [{ ...saved, player }, { player }];
  });
  // 이미 지급했으니 알리지 못해도 실패로 돌려주지 않는다. 같은 영수증을 다시 보내면 또 알린다
  await deal.settle?.().catch((error) => logger.error("구매 확인을 알리지 못함", { uid, error }));
  return result;
}
