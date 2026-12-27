import { createHash, createHmac, verify } from "node:crypto";
import type { Request } from "firebase-functions/v2/https";
import { sameText, sha256 } from "../core/crypto.js";
import { db, serverNow } from "../core/firebase.js";
import { deny, docId, env, envList } from "../core/input.js";
import { updatePlayer } from "../core/players.js";
import { getTodayKey } from "../shared/calendar.js";
import { applyReward, MAX_HEARTS } from "../shared/player.js";

/**
 * 광고를 끝까지 봤다고 광고사가 서버에 직접 알려 주는 주소(SSV). 화면이 봤다고 하는 말은 믿지 않는다.
 * 무엇을 얼마나 줄지도 광고사가 보낸 값이 아니라 여기서 정한다.
 */
const HEARTS_PER_AD = 1;
const ADS_PER_DAY = 10;
const ADMOB_KEYS = "https://www.gstatic.com/admob/reward/verifier-keys.json";

type Query = Record<string, string>;
interface Watched {
  uid: string;
  transactionId: string;
  adUnit: string;
}

let admobKeys: { until: number; keys: Map<string, string> } | null = null;

async function admobKey(id: string) {
  if (!admobKeys || admobKeys.until < Date.now()) {
    const response = await fetch(ADMOB_KEYS);
    if (!response.ok) return deny("unavailable", "AdMob 공개 키를 받지 못했습니다.");
    const { keys } = (await response.json()) as { keys: { keyId: number; pem: string }[] };
    admobKeys = {
      until: Date.now() + 23 * 60 * 60_000,
      keys: new Map(keys.map(({ keyId, pem }) => [String(keyId), pem])),
    };
  }
  return admobKeys.keys.get(id) ?? deny("permission-denied", "모르는 AdMob 키입니다.");
}

/** 서명한 내용. 주소의 &signature= 앞까지이고, 광고사는 %로 바꾸기 전의 글자에 서명한다. */
export function signedPart(rawQuery: string) {
  try {
    return decodeURIComponent(rawQuery.slice(0, Math.max(0, rawQuery.indexOf("&signature="))));
  } catch {
    return "";
  }
}

async function readAdmob(rawQuery: string, query: Query): Promise<Watched> {
  const content = signedPart(rawQuery);
  const { signature = "", key_id: keyId = "" } = query;
  if (!content || !signature) return deny("invalid-argument", "서명이 없습니다.");
  const signed = verify(
    "sha256",
    Buffer.from(content),
    { key: await admobKey(keyId), dsaEncoding: "der" },
    Buffer.from(signature, "base64url"),
  );
  if (!signed) return deny("permission-denied", "서명이 맞지 않습니다.");
  return {
    uid: query.user_id,
    transactionId: query.transaction_id,
    adUnit: query.ad_unit,
  };
}

function readUnity(query: Query): Watched {
  if (query.hmac) {
    const secret = env("UNITY_ADS_SSV_SECRET");
    if (!secret) return deny("failed-precondition", "UNITY_ADS_SSV_SECRET이 없습니다.");
    const content = Object.keys(query)
      .filter((key) => key !== "hmac")
      .sort()
      .map((key) => `${key}=${query[key]}`)
      .join(",");
    const expected = createHmac("md5", secret).update(content).digest("hex");
    if (!sameText(expected, query.hmac.toLowerCase()))
      return deny("permission-denied", "서명이 맞지 않습니다.");
    return { uid: query.sid, transactionId: query.oid, adUnit: query.placement ?? "" };
  }
  const secret = env("UNITY_LEVELPLAY_SSV_SECRET");
  if (!secret) return deny("failed-precondition", "UNITY_LEVELPLAY_SSV_SECRET이 없습니다.");
  const { timestamp = "", eventId = "", userId = "", rewards = "", signature = "" } = query;
  const expected = createHash("md5")
    .update(`${timestamp}${eventId}${userId}${rewards}${secret}`)
    .digest("hex");
  if (!sameText(expected, signature.toLowerCase()))
    return deny("permission-denied", "서명이 맞지 않습니다.");
  return { uid: userId, transactionId: eventId, adUnit: query.placementName ?? "" };
}

async function giveHeart(network: string, { uid, transactionId, adUnit }: Watched) {
  // 다른 앱의 광고로 만든 서명도 AdMob 키로는 맞으므로 내 광고 자리인지 따로 본다
  if (!envList("AD_UNIT_IDS").includes(adUnit))
    return deny("permission-denied", "등록하지 않은 광고 자리입니다.");
  const receipt = db.doc(`adRewards/${network}_${sha256(docId(transactionId, "광고 번호를"))}`);
  const today = getTodayKey();
  return updatePlayer(docId(uid, "계정을"), async (saved, tx) => {
    const counter = db.doc(`adRewards/${uid}_${today}`);
    const [seen, count] = await tx.getAll(receipt, counter);
    const watched = Number(count.data()?.count ?? 0);
    const { profile } = saved.player;
    if (seen.exists || watched >= ADS_PER_DAY || profile.hearts >= MAX_HEARTS)
      return [saved, false];
    const expireAt = new Date(Date.now() + 60 * 86_400_000);
    tx.set(receipt, { uid, network, adUnit, createdAt: serverNow(), expireAt });
    tx.set(counter, { uid, count: watched + 1, expireAt });
    const player = { ...saved.player, profile: applyReward(profile, { hearts: HEARTS_PER_AD }) };
    return [{ ...saved, player }, true];
  });
}

/** `/admob`과 `/unity`만 받는다. 광고사가 기대하는 답을 글자로 돌려준다. */
export async function adCallback(request: Request) {
  const query = Object.fromEntries(
    Object.entries(request.query).map(([key, value]) => [
      key,
      String(Array.isArray(value) ? value[0] : value),
    ]),
  );
  if (request.path === "/admob") {
    const rawQuery = request.originalUrl.split("?")[1] ?? "";
    await giveHeart("admob", await readAdmob(rawQuery, query));
    return "OK";
  }
  if (request.path === "/unity") {
    const watched = readUnity(query);
    await giveHeart("unity", watched);
    return query.hmac ? "1" : `${watched.transactionId}:OK`;
  }
  return deny("not-found", "없는 주소입니다.");
}
