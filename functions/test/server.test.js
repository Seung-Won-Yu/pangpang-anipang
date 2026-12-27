/**
 * 서버 함수를 이 컴퓨터의 Firestore·Auth 에뮬레이터에 대고 돌려 본다.
 * `npm run test:server`가 에뮬레이터를 켜고 이 파일을 부른다. 진짜 프로젝트에는 닿지 않는다.
 */
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import { before, beforeEach, test } from "node:test";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)
  throw new Error("에뮬레이터 안에서만 돌립니다. npm run test:server를 쓰세요.");
process.env.UNITY_ADS_SSV_SECRET = "test-secret";
process.env.AD_UNIT_IDS = "heart-button";
process.env.LIVEOPS_ADMIN_UIDS = "admin";

const { db, auth } = await import("../lib/core/firebase.js");
const account = await import("../lib/player/account.js");
const matches = await import("../lib/play/matches.js");
const { getLeaderboard } = await import("../lib/play/scores.js");
const friends = await import("../lib/social/friends.js");
const guild = await import("../lib/social/guild.js");
const { adCallback } = await import("../lib/commerce/ads.js");
const { verifyPurchase } = await import("../lib/commerce/purchases.js");
const { settleWeek } = await import("../lib/ops/weekly.js");
const notifications = await import("../lib/ops/notifications.js");
const { getWeekKey } = await import("../lib/shared/calendar.js");

const project = process.env.GCLOUD_PROJECT;
const reset = () =>
  fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`,
    { method: "DELETE" },
  );
/** 로그인 계정을 만든다. 앞의 시험이 지웠으면 다시 만든다. */
const signUp = (uid) => auth.createUser({ uid }).catch(() => {});
/** 이 사람이 주인이거나 이 사람을 가리키는 문서. 제 때 지워지는 횟수 기록은 뺀다. */
async function tracesOf(uid) {
  const found = [];
  const look = async (collection) => {
    for (const ref of await collection.listDocuments()) {
      const data = (await ref.get()).data() ?? {};
      if (ref.id === uid || Object.values(data).includes(uid)) found.push(ref.path);
      for (const inner of await ref.listCollections()) await look(inner);
    }
  };
  for (const collection of await db.listCollections())
    if (collection.id !== "rateLimits") await look(collection);
  return found;
}
const user = (uid) => db.doc(`users/${uid}`);
/** 마켓과 광고사에 묻는 것만 가짜로 답한다. 에뮬레이터에 가는 요청은 그대로 둔다. */
async function withFetch(answer, job) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) =>
    /apple\.com|gstatic\.com/.test(String(url)) ? answer(String(url)) : real(url, init);
  try {
    return await job();
  } finally {
    globalThis.fetch = real;
  }
}
const refused = (code) => (error) => error.code === code;

const run = {
  score: 40_000,
  matchedCells: 200,
  maxCombo: 12,
  specialTriggers: 5,
  specialCreates: 6,
  feverCount: 2,
  missionDone: true,
  haul: { puppy: 60 },
};
/** 판 하나를 연다. 60초를 기다리는 대신 시작 시각을 당겨 놓는다. */
async function open(uid, ask = { mode: "rush" }, ago = 65_000) {
  const { match } = await matches.startMatch(uid, ask);
  await user(uid).update({ "open.startedAtMs": Date.now() - ago });
  return match;
}
const play = async (uid, score = run.score, ask) => {
  const { id } = await open(uid, ask);
  return matches.finish(uid, { matchId: id, run: { ...run, score } });
};

before(async () => {
  assert.match(project, /^demo-/);
  for (const uid of ["user-b", "user-c"]) await signUp(uid);
});
beforeEach(async () => {
  await reset();
  await signUp("user-a");
  for (const uid of ["user-a", "user-b", "user-c"])
    await account.signIn(uid, { nickname: `이름${uid.at(-1)}` });
});

test("처음 들어오면 기록이 생기고 다시 들어와도 그대로다", async () => {
  await matches.act("user-a", { name: "rename", input: { nickname: "바둑이" } });
  const { player } = await account.signIn("user-a", { nickname: "다른 이름" });
  assert.equal(player.profile.nickname, "바둑이");
});

test("기록이 없는 사람과 제재된 사람은 막는다", async () => {
  await assert.rejects(
    matches.startMatch("nobody", { mode: "rush" }),
    refused("failed-precondition"),
  );
  await db.doc("moderationBans/user-a").set({ active: true });
  await assert.rejects(
    matches.startMatch("user-a", { mode: "rush" }),
    refused("permission-denied"),
  );
  await assert.rejects(friends.getFriends("user-a"), refused("permission-denied"));
});

test("판을 끝내면 기록과 순위표가 함께 바뀌고, 다시 보내도 한 번만 셈한다", async () => {
  const { id } = await open("user-a");
  const first = await matches.finish("user-a", { matchId: id, run });
  const again = await matches.finish("user-a", { matchId: id, run });
  assert.deepEqual(again.outcome, first.outcome);
  assert.equal(again.player.profile.totalPlays, 1);
  assert.equal(again.player.profile.stars, first.player.profile.stars);
  for (const scope of ["today", "weekly", "all"]) {
    const { entries } = await getLeaderboard("user-b", { scope, audience: "global" });
    assert.deepEqual(entries, [{ nickname: "이름a", score: 40_000, maxCombo: 12, mine: false }]);
  }
});

test("있을 수 없는 판은 저장하지 않는다", async () => {
  const bad = [
    // 뽑은 칸에 견주어 점수, 인형, 콤보가 너무 많다
    [{ ...run, score: 2_000_000 }, 65_000],
    [{ ...run, haul: { puppy: 300 } }, 65_000],
    [{ ...run, maxCombo: 100 }, 65_000],
    [run, 10_000],
    [{ ...run, haul: { puppy: 90_000 } }, 65_000],
    [{ ...run, specialCreates: 900 }, 65_000],
  ];
  for (const [report, ago] of bad) {
    await user("user-a").update({ hearts: 5 });
    const { id } = await open("user-a", { mode: "rush" }, ago);
    await assert.rejects(
      matches.finish("user-a", { matchId: id, run: report }),
      refused("failed-precondition"),
    );
  }
  await assert.rejects(
    matches.finish("user-a", { matchId: "m_fake", run }),
    refused("failed-precondition"),
  );
  assert.equal((await user("user-a").get()).data().totalPlays, 0);
});

test("하트가 떨어지면 판을 열지 못한다", async () => {
  for (let i = 0; i < 5; i++)
    assert.ok((await matches.startMatch("user-a", { mode: "rush" })).match);
  assert.equal((await matches.startMatch("user-a", { mode: "rush" })).match, null);
});

test("응답을 못 받아 다시 부탁하면 하트를 또 쓰지 않고 같은 판을 준다", async () => {
  const ask = { mode: "versus", level: "easy", request: "try-1" };
  const first = await matches.startMatch("user-a", ask);
  const again = await matches.startMatch("user-a", ask);
  assert.equal(again.match.id, first.match.id);
  assert.equal(again.forfeit, null);
  assert.equal(again.player.profile.hearts, first.player.profile.hearts);
  const next = await matches.startMatch("user-a", { ...ask, request: "try-2" });
  assert.equal(next.forfeit.won, false);
});

test("대전을 끝내지 않고 나가면 다음 판을 열 때 진 것으로 셈한다", async () => {
  await open("user-a", { mode: "versus", level: "easy" });
  const { forfeit, player } = await matches.startMatch("user-a", { mode: "rush" });
  assert.equal(forfeit.won, false);
  assert.ok(player.profile.rp < 1000);
});

test("열리지 않은 스테이지는 시작하지 못하고, 통과하면 못 깬 횟수가 지워진다", async () => {
  await assert.rejects(
    matches.startMatch("user-a", { mode: "stage", stage: 5 }),
    refused("failed-precondition"),
  );
  const stage = { mode: "stage", stage: 1 };
  await play("user-a", 3, stage);
  assert.deepEqual((await user("user-a").get()).data().records.misses, { 1: 1 });
  await play("user-a", 40_000, stage);
  assert.equal((await user("user-a").get()).data().records.misses[1], 0);
});

test("코드로 친구가 되고, 차단하면 서로 사라진다", async () => {
  const { code } = await friends.getFriends("user-b");
  assert.equal((await friends.getFriends("user-b")).code, code);
  assert.equal((await friends.addFriend("user-a", { code: code.toLowerCase() })).added, "이름b");
  assert.equal((await friends.getFriends("user-b")).friends[0].nickname, "이름a");
  await play("user-b", 30_000);
  await play("user-c", 50_000);
  const { entries } = await getLeaderboard("user-a", { scope: "all", audience: "friends" });
  assert.deepEqual(
    entries.map(({ score }) => score),
    [30_000],
  );

  const after = await friends.blockUser("user-b", { userId: "user-a" });
  assert.deepEqual([after.friends.length, after.blocked.length], [0, 1]);
  assert.equal((await friends.getFriends("user-a")).friends.length, 0);
  await assert.rejects(friends.addFriend("user-a", { code }), refused("not-found"));
  await assert.rejects(friends.addFriend("user-a", { code: "ABCDEF" }), refused("not-found"));
});

test("제재된 사람은 친구를 맺거나 신고하지 못한다", async () => {
  const { code } = await friends.getFriends("user-b");
  await db.doc("moderationBans/user-a").set({ active: true });
  for (const job of [
    () => friends.addFriend("user-a", { code }),
    () => friends.blockUser("user-a", { userId: "user-b" }),
    () => friends.reportUser("user-a", { userId: "user-b", reason: "spam" }),
  ])
    await assert.rejects(job(), refused("permission-denied"));
});

test("친구 코드를 계속 찍어 보면 막는다", async () => {
  for (let i = 0; i < 20; i++)
    await friends.addFriend("user-a", { code: "ABCDEF" }).catch(() => {});
  await assert.rejects(
    friends.addFriend("user-a", { code: "ABCDEF" }),
    refused("resource-exhausted"),
  );
});

test("길드 보스는 끝낸 판마다 한 번 맞고, 주가 바뀌면 새로 선다", async () => {
  const made = (await guild.createGuild("user-a", { name: "솜뭉치" })).guild;
  await guild.joinGuild("user-b", { guildId: made.id });
  await assert.rejects(
    guild.joinGuild("user-b", { guildId: made.id }),
    refused("failed-precondition"),
  );
  await play("user-b", 40_000);
  const hit = (await guild.getGuild("user-a")).guild;
  assert.equal(hit.boss.hp, hit.boss.hpMax - 400);
  assert.deepEqual(
    [hit.members[0].id, hit.members[0].weekly, hit.weeklyScore],
    ["user-b", 400, 400],
  );

  await db.doc(`guilds/${made.id}`).update({ weekKey: "2026-W01", bossHp: 0 });
  const next = (await guild.getGuild("user-a")).guild;
  assert.deepEqual([next.level, next.boss.hp, next.weeklyScore], [2, 550_000, 0]);

  await assert.rejects(
    guild.kickGuildMember("user-b", { userId: "user-a" }),
    refused("permission-denied"),
  );
  await guild.leaveGuild("user-a");
  assert.equal((await guild.getGuild("user-b")).guild.leading, true);
  await guild.leaveGuild("user-b");
  assert.equal((await db.doc(`guilds/${made.id}`).get()).exists, false);
});

test("복원 코드는 기록을 복사하지 않고 옮긴다", async () => {
  await play("user-a");
  const { code: friendCode } = await friends.getFriends("user-a");
  await friends.addFriend("user-c", { code: friendCode });
  const { id } = (await guild.createGuild("user-a", { name: "솜뭉치" })).guild;
  const lastWeek = getWeekKey(Date.now() - 7 * 86_400_000);
  await db.doc("purchases/google_x").set({ uid: "user-a", transactionId: "x" });
  await db.doc(`scores/${lastWeek}_user-a`).set({ uid: "user-a", period: lastWeek, score: 9 });
  await db.doc(`weeklyRewards/${lastWeek}_user-a`).set({ uid: "user-a", week: lastWeek });
  await notifications.registerPushToken("user-a", { token: "t".repeat(40) });
  await notifications.updateNotifications("user-a", { enabled: false, topics: [] });
  await friends.blockUser("user-a", { userId: "user-d" });
  await db.doc("userBlocks/user-e/items/user-a").set({ blockedUserId: "user-a" });
  const { code } = await account.createRestoreCode("user-a");
  assert.equal(code.length, 10);

  const { player } = await account.restorePlayer("user-b", { code });
  assert.equal(player.profile.nickname, "이름a");
  assert.equal(player.profile.bestScore, 40_000);
  assert.equal((await user("user-a").get()).exists, false);
  const mine = await friends.getFriends("user-b");
  assert.deepEqual([mine.code, mine.friends[0].id], [friendCode, "user-c"]);
  assert.equal((await guild.getGuild("user-b")).guild.id, id);
  assert.equal((await guild.getGuild("user-b")).guild.leading, true);
  const { entries } = await getLeaderboard("user-b", { scope: "all", audience: "global" });
  assert.deepEqual(
    entries.map(({ mine: my }) => my),
    [true],
  );
  await assert.rejects(account.restorePlayer("user-c", { code }), refused("not-found"));

  assert.deepEqual(await tracesOf("user-a"), []);
  assert.equal((await db.doc("purchases/google_x").get()).data().uid, "user-b");
  assert.equal((await settleWeek(lastWeek)).paid, 0);
  assert.equal((await notifications.getNotifications("user-b")).enabled, false);
  assert.deepEqual(
    mine.blocked.map(({ id: blocked }) => blocked),
    ["user-d"],
  );
  assert.ok((await db.doc("userBlocks/user-e/items/user-b").get()).exists);
  await assert.rejects(auth.getUser("user-a"));
});

test("제재된 계정은 복원 코드로 빠져나가지 못하고, 틀린 코드는 다섯 번까지다", async () => {
  const { code } = await account.createRestoreCode("user-a");
  await db.doc("moderationBans/user-a").set({ active: true });
  await assert.rejects(account.restorePlayer("user-b", { code }), refused("permission-denied"));
  for (let i = 0; i < 4; i++)
    await assert.rejects(
      account.restorePlayer("user-b", { code: "AAAAAAAAAA" }),
      refused("not-found"),
    );
  await assert.rejects(account.restorePlayer("user-b", { code }), refused("resource-exhausted"));
});

test("계정을 지우면 딸린 기록이 남지 않고, 영수증은 이름만 지운다", async () => {
  await play("user-a");
  const { code } = await friends.getFriends("user-a");
  await friends.addFriend("user-b", { code });
  await friends.blockUser("user-a", { userId: "user-c" });
  await friends.blockUser("user-c", { userId: "user-a" });
  await friends.reportUser("user-a", { userId: "user-c", reason: "spam" });
  await friends.reportUser("user-c", { userId: "user-a", reason: "spam" });
  await notifications.registerPushToken("user-a", { token: "t".repeat(40) });
  await guild.createGuild("user-a", { name: "솜뭉치" });
  await db.doc("purchases/google_x").set({ uid: "user-a", transactionId: "x" });
  const file = await account.exportPlayer("user-a");
  assert.equal(file.profile.bestScore, 40_000);
  assert.deepEqual([file.scores.length, file.purchases.length, file.reports.length], [3, 1, 1]);

  await account.deletePlayer("user-a");
  await assert.rejects(auth.getUser("user-a"));
  assert.equal((await friends.getFriends("user-b")).friends.length, 0);
  assert.deepEqual((await db.doc("purchases/google_x").get()).data(), {
    uid: null,
    transactionId: "x",
  });
  assert.deepEqual(await tracesOf("user-a"), []);
  // 다른 기기에 남은 로그인으로 빈 기록이 되살아나지 않는다
  await assert.rejects(account.signIn("user-a", {}), refused("unauthenticated"));
  await assert.rejects(
    notifications.registerPushToken("user-a", { token: "t".repeat(40) }),
    refused("not-found"),
  );
});

test("광고 보상은 서명과 광고 자리가 맞을 때 한 번만 준다", async () => {
  const watch = (query, secret = "test-secret") => {
    const content = Object.keys(query)
      .sort()
      .map((key) => `${key}=${query[key]}`)
      .join(",");
    const hmac = createHmac("md5", secret).update(content).digest("hex");
    return adCallback({ path: "/unity", query: { ...query, hmac }, originalUrl: "/unity" });
  };
  await user("user-a").update({ hearts: 1, lastHeartAt: Date.now() });
  const seen = { sid: "user-a", oid: "ad-0001", placement: "heart-button" };
  assert.equal(await watch(seen), "1");
  await watch(seen);
  assert.equal((await user("user-a").get()).data().hearts, 2);
  await assert.rejects(watch(seen, "wrong"), refused("permission-denied"));
  await assert.rejects(
    watch({ ...seen, oid: "ad-0002", placement: "x" }),
    refused("permission-denied"),
  );
});

test("AdMob은 %로 바꾸기 전의 글자에 한 서명을 확인한다", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const query = { ad_unit: "heart-button", reward_item: "하트", transaction_id: "ad-0003" };
  const plain = Object.entries({ ...query, user_id: "user-a" })
    .map((pair) => pair.join("="))
    .join("&");
  const signature = sign("sha256", Buffer.from(plain), privateKey).toString("base64url");
  const originalUrl = `/admob?${encodeURI(plain)}&signature=${signature}&key_id=7`;
  await user("user-a").update({ hearts: 1, lastHeartAt: Date.now() });
  await withFetch(
    () => Response.json({ keys: [{ keyId: 7, pem }] }),
    () =>
      adCallback({
        path: "/admob",
        query: { ...query, user_id: "user-a", signature, key_id: "7" },
        originalUrl,
      }),
  );
  assert.equal((await user("user-a").get()).data().hearts, 2);
});

test("App Store 결제는 한 번만 지급하고, 달이 바뀐 뒤 산 패스는 새 시즌에 열린다", async () => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  Object.assign(process.env, {
    APPLE_IAP_ISSUER_ID: "issuer",
    APPLE_IAP_KEY_ID: "key",
    APPLE_IAP_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
    APPLE_IAP_BUNDLE_ID: "app.test",
  });
  const deal = { productId: "season_pass_s2", bundleId: "app.test", transactionId: "2000001" };
  const body = Buffer.from(JSON.stringify(deal)).toString("base64url");
  const asked = [];
  // 시험 결제라 실제 거래에는 없고 시험 거래에만 있다
  const store = (url) => {
    asked.push(new URL(url).host);
    return url.includes("sandbox")
      ? Response.json({ signedTransactionInfo: `a.${body}.c` })
      : new Response("", { status: 404 });
  };
  const buy = (uid) =>
    withFetch(store, () =>
      verifyPurchase(uid, { platform: "apple", productId: deal.productId, token: "2000001" }),
    );
  await assert.rejects(buy("user-a"), refused("unavailable"));
  assert.deepEqual(asked, ["api.storekit.apple.com"]);

  process.env.ALLOW_TEST_PURCHASES = "true";
  const { records } = (await user("user-a").get()).data();
  const { seasonId } = records.pass;
  await user("user-a").update({ "records.pass.seasonId": "month-2020-01" });
  const { player } = await buy("user-a");
  assert.equal(player.records.pass.seasonId, seasonId);
  assert.equal(player.profile.seasonPassPremium, true);
  const again = await buy("user-a");
  assert.equal(again.player.profile.stars, player.profile.stars);
  await assert.rejects(buy("user-b"), refused("already-exists"));
});

test("주간 정산은 여러 번 돌려도 한 번만 주고, 제재된 사람은 뺀다", async () => {
  await play("user-a", 50_000);
  await play("user-b", 40_000);
  await play("user-c", 30_000);
  const stars = async (uid) => (await user(uid).get()).data().stars;
  const before = await stars("user-a");
  const first = await settleWeek(getWeekKey());
  assert.deepEqual([first.total, first.paid], [3, 1]);
  assert.equal((await settleWeek(getWeekKey())).paid, 0);
  assert.equal(await stars("user-a"), before + 500);
  await db.recursiveDelete(db.collection("weeklyRewards"));
  await db.doc("moderationBans/user-a").set({ active: true });
  assert.equal((await settleWeek(getWeekKey())).paid, 0);
  await db.doc("moderationBans/user-a").set({ active: true, expiresAt: Date.now() - 1 });
  assert.equal((await settleWeek(getWeekKey())).paid, 1);
});

test("알림을 끄면 그 사람의 기기가 보낼 대상에서 빠진다", async () => {
  await notifications.registerPushToken("user-a", { token: "t".repeat(40) });
  const ask = { topic: "heart_full", title: "하트", body: "가득 찼어요", dryRun: true };
  assert.equal((await notifications.sendPushCampaign("admin", ask)).targeted, 1);
  await notifications.updateNotifications("user-a", { enabled: false, topics: ["heart_full"] });
  assert.equal((await notifications.sendPushCampaign("admin", ask)).targeted, 0);
  await assert.rejects(notifications.sendPushCampaign("user-a", ask), refused("permission-denied"));
});

test("알림을 보내다 멈추면 보낸 곳 다음부터 이어 간다", async () => {
  for (const uid of ["user-a", "user-b", "user-c"])
    await notifications.registerPushToken(uid, { token: uid.repeat(5) });
  const ids = (await db.collection("pushTokens").listDocuments()).map(({ id }) => id).sort();
  const ask = { topic: "heart_full", title: "하트", body: "가득 찼어요", dryRun: true };
  await db.doc("pushCampaigns/campaign-1").set({ ...ask, after: ids[0], targeted: 1, sent: 1 });
  const { targeted } = await notifications.sendPushCampaign("admin", {
    ...ask,
    campaignId: "campaign-1",
  });
  assert.equal(targeted, 3);
  await assert.rejects(
    notifications.sendPushCampaign("admin", { ...ask, campaignId: "campaign-1" }),
    refused("failed-precondition"),
  );
});
