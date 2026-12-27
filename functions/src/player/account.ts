import { logger } from "firebase-functions";
import { randomCode, sha256 } from "../core/crypto.js";
import { deleteAll, eachDoc, plain, refsOf, toMillis } from "../core/documents.js";
import { auth, db, serverNow } from "../core/firebase.js";
import { banDoc, blockDoc, denyIfBanned, limitRate, requireGoodStanding } from "../core/guards.js";
import { deny, text, type Input } from "../core/input.js";
import { playerData, readPlayer, updatePlayer, userDoc } from "../core/players.js";
import { dropMember } from "../social/guild.js";
import { rewardDoc } from "../ops/weekly.js";
import { scoreDoc } from "../play/scores.js";
import { getTodayKey, getWeekKey } from "../shared/calendar.js";
import { isAuthProviderId, sanitizeNickname, type AuthProviderId } from "../shared/player.js";
import { refresh } from "../shared/records.js";

const RESTORE_CODE_LENGTH = 10;
const DAY_MS = 24 * 60 * 60_000;
const RESTORE_CODE_MS = DAY_MS;

const restoreDoc = (code: string) => db.doc(`restoreCodes/${sha256(code)}`);
const prefsDoc = (uid: string) => db.doc(`notificationPrefs/${uid}`);
const blockList = (uid: string) => db.collection(`userBlocks/${uid}/items`);
const friendsOf = (uid: string) => db.collection(`friends/${uid}/items`);

export async function signIn(uid: string, { nickname }: Input) {
  // 지운 계정의 로그인 표는 한 시간쯤 더 통한다. 다른 기기가 그 표로 빈 기록을 되살리지 않게 한다
  if (!(await userDoc(uid).get()).exists)
    await auth.getUser(uid).catch((error) => {
      if (error?.code !== "auth/user-not-found") throw error;
      return deny("unauthenticated", "지운 계정이에요. 다시 들어와 주세요.");
    });
  const create = { nickname: sanitizeNickname(nickname) };
  return updatePlayer(
    uid,
    (saved) => {
      const fresh = refresh(saved.player);
      return [{ ...saved, player: fresh.player }, fresh];
    },
    { create },
  );
}

/** 이 계정에 이어 둔 소셜 로그인을 기록에 남긴다. 조회에 실패하면 원래 값을 그대로 둔다. */
export async function syncProviders(uid: string) {
  const { providerData } = await auth.getUser(uid);
  const linked = providerData.map(({ providerId }) => providerId).filter(isAuthProviderId);
  const linkedProviders: AuthProviderId[] = linked.length ? linked : ["anonymous"];
  return updatePlayer(uid, (saved) => {
    const profile = {
      ...saved.player.profile,
      linkedProviders,
      authProvider: linkedProviders[linkedProviders.length - 1],
    };
    const player = { ...saved.player, profile };
    return [{ ...saved, player }, { player }];
  });
}

/** 다른 기기로 기록을 옮기는 코드. 새로 만들면 앞의 코드는 못 쓴다. */
export async function createRestoreCode(uid: string) {
  await requireGoodStanding(uid);
  await limitRate(uid, "restore-create", 5, 60 * 60_000);
  const code = randomCode(RESTORE_CODE_LENGTH);
  const expiresAtMs = Date.now() + RESTORE_CODE_MS;
  await deleteAll(await refsOf(db.collection("restoreCodes").where("uid", "==", uid)));
  // 저장소가 새어도 코드를 알 수 없게 값 대신 해시만 둔다
  await restoreDoc(code).create({ uid, expiresAtMs, expireAt: new Date(expiresAtMs) });
  return { code, expiresAtMs };
}

/** 이 사람을 차단한 모든 목록에서 이 사람의 줄 */
const blocksOn = (uid: string) => db.collectionGroup("items").where("blockedUserId", "==", uid);
/** 이 사람의 것이지만 게임 기록 문서 밖에 있는 것들. 모두 uid 칸에 주인을 적는다. */
const OWNED = ["pushTokens", "adRewards", "weeklyRewards", "events"];

/**
 * 코드를 만든 계정의 기록을 이 계정으로 옮긴다. 복사가 아니라 이전이라 원래 계정은 없어진다.
 * 순위표, 친구, 길드 자리, 결제한 영수증도 함께 옮긴다.
 */
export async function restorePlayer(uid: string, input: Input) {
  const { from, player } = await movePlayer(uid, input);
  await moveRest(from, uid);
  return { player };
}

/** 없어도 놀 수 있는 것들을 마저 옮기고 원래 계정을 닫는다. 도중에 멈춰도 기록은 이미 옮겨졌다. */
async function moveRest(from: string, uid: string) {
  try {
    const [mine, theirs, reports, ...owned] = await Promise.all([
      blockList(from).get(),
      refsOf(blocksOn(from)),
      refsOf(db.collection("reports").where("targetUserId", "==", from)),
      ...OWNED.map((name) => refsOf(db.collection(name).where("uid", "==", from))),
    ]);
    // 하루 광고 수를 적은 문서는 이름에 계정이 들어 있어 그대로 두면 저절로 지워진다
    await eachDoc(owned.flat(), (batch, ref) => batch.update(ref, { uid }));
    await eachDoc(reports, (batch, ref) => batch.update(ref, { targetUserId: uid }));
    const blocked = mine.docs.map(({ id }) => id).filter((id) => id !== uid);
    const blocker = theirs.map((ref) => ref.parent.parent!.id).filter((id) => id !== uid);
    await eachDoc(
      [...blocked.map((id) => blockDoc(uid, id)), ...blocker.map((id) => blockDoc(id, uid))],
      (batch, ref) => batch.set(ref, { blockedUserId: ref.id, createdAt: serverNow() }),
    );
    await deleteAll([...mine.docs.map(({ ref }) => ref), ...theirs]);
    await auth.deleteUser(from);
  } catch (error) {
    logger.error("옮긴 계정을 다 정리하지 못함", { from, uid, error });
  }
}

async function movePlayer(uid: string, input: Input) {
  // 코드를 하나씩 넣어 보며 찾지 못하게 한다
  await limitRate(uid, "restore", 5, 60 * 60_000);
  const code = text(input.code, RESTORE_CODE_LENGTH).toUpperCase();
  const wrong = "코드가 틀렸거나 기한이 지났어요.";
  if (code.length !== RESTORE_CODE_LENGTH) return deny("invalid-argument", wrong);

  return db.runTransaction(async (tx) => {
    const ticket = await tx.get(restoreDoc(code));
    const { uid: from, expiresAtMs = 0 } = ticket.data() ?? {};
    if (typeof from !== "string" || expiresAtMs < Date.now()) return deny("not-found", wrong);
    if (from === uid) return deny("failed-precondition", "지금 쓰고 있는 기록이에요.");

    // 지난주 점수도 옮겨야 월요일 새벽에 주는 순위 보상을 받는다
    const lastWeek = getWeekKey(Date.now() - 7 * DAY_MS);
    const periods = [getTodayKey(), getWeekKey(), lastWeek, "all"];
    const [source, target, fromBan, myBan, prefs, paid, ...scores] = await tx.getAll(
      userDoc(from),
      userDoc(uid),
      banDoc(from),
      banDoc(uid),
      prefsDoc(from),
      rewardDoc(lastWeek, from),
      ...periods.map((period) => scoreDoc(period, from)),
    );
    denyIfBanned(fromBan.data());
    denyIfBanned(myBan.data());
    const data = source.data();
    if (!data) return deny("not-found", wrong);
    const mine = target.data();
    if (mine?.guildId)
      return deny("failed-precondition", "지금 들어간 길드에서 나온 뒤에 옮겨 주세요.");
    const [friends, purchases] = await Promise.all([
      tx.get(friendsOf(from)),
      tx.get(db.collection("purchases").where("uid", "==", from)),
    ]);
    const guildRef = data.guildId ? db.doc(`guilds/${data.guildId}`) : null;
    const guild = guildRef ? (await tx.get(guildRef)).data() : null;

    // 여기부터는 쓰기만 한다
    const moved = readPlayer(uid, {
      ...data,
      authProvider: mine?.authProvider,
      linkedProviders: mine?.linkedProviders,
    });
    const { friendCode = null } = data;
    tx.set(userDoc(uid), {
      ...playerData({ ...moved, open: null }),
      friendCode,
      createdAt: data.createdAt ?? serverNow(),
      restoredAt: serverNow(),
    });
    tx.delete(userDoc(from));
    tx.delete(ticket.ref);
    tx.delete(prefs.ref);
    if (prefs.exists) tx.set(prefsDoc(uid), prefs.data()!);
    // 이미 받은 순위 보상을 새 계정으로 또 받지 않게 한다
    if (paid.exists) tx.set(rewardDoc(lastWeek, uid), { ...paid.data(), uid });
    tx.delete(paid.ref);
    for (const { ref } of purchases.docs) tx.update(ref, { uid });
    if (friendCode) tx.set(db.doc(`friendCodes/${friendCode}`), { uid });
    if (mine?.friendCode && mine.friendCode !== friendCode)
      tx.delete(db.doc(`friendCodes/${mine.friendCode}`));
    scores.forEach((score, i) => {
      const row = score.data();
      if (!row) return;
      tx.set(scoreDoc(periods[i], uid), { ...row, uid });
      tx.delete(score.ref);
    });
    for (const { id, ref } of friends.docs) {
      tx.delete(ref);
      tx.delete(friendsOf(id).doc(from));
      if (id === uid) continue;
      tx.set(friendsOf(uid).doc(id), { since: serverNow() });
      tx.set(friendsOf(id).doc(uid), { since: serverNow() });
    }
    if (guildRef && guild?.members?.[from]) {
      const { [from]: seat, ...others } = guild.members;
      tx.update(guildRef, {
        members: { ...others, [uid]: seat },
        ownerId: guild.ownerId === from ? uid : guild.ownerId,
      });
    }
    return { from, player: moved.player };
  });
}

/** 내 기록을 파일로 받는다. 나를 신고한 사람처럼 다른 사람의 정보는 넣지 않는다. */
export async function exportPlayer(uid: string) {
  await limitRate(uid, "export", 10, 60 * 60_000);
  const mine = (name: string, field = "uid") => db.collection(name).where(field, "==", uid).get();
  const [user, friends, scores, purchases, reports, notifications] = await Promise.all([
    userDoc(uid).get(),
    friendsOf(uid).get(),
    mine("scores"),
    mine("purchases"),
    mine("reports", "reporterId"),
    prefsDoc(uid).get(),
  ]);
  const data = user.data();
  if (!data) return deny("not-found", "저장된 기록이 없어요.");
  const { player } = readPlayer(uid, data);
  const rows = (found: FirebaseFirestore.QuerySnapshot) =>
    found.docs.map((doc) => plain(doc.data()));
  return {
    exportedAt: new Date().toISOString(),
    uid,
    ...player,
    createdAt: new Date(toMillis(data.createdAt) ?? 0).toISOString(),
    friends: friends.size,
    scores: rows(scores),
    purchases: rows(purchases),
    reports: rows(reports),
    notifications: plain(notifications.data() ?? null),
  };
}

/** 계정과 딸린 기록을 모두 지운다. */
export async function deletePlayer(uid: string) {
  // 길드장이 사라진 길드가 남지 않게 먼저 자리를 넘긴다
  await db.runTransaction(async (tx) => {
    const { guildId } = (await tx.get(userDoc(uid))).data() ?? {};
    const guild = guildId ? (await tx.get(db.doc(`guilds/${guildId}`))).data() : null;
    if (guild?.members?.[uid]) dropMember(tx, guildId, guild, uid);
    if (guildId) tx.update(userDoc(uid), { guildId: null });
  });

  const mine = (name: string, field = "uid") => refsOf(db.collection(name).where(field, "==", uid));
  const owned = ["scores", "friendCodes", "restoreCodes", "rateLimits", ...OWNED];
  const [friends, blocks, blockedBy, purchases, reports, reported, ...lists] = await Promise.all([
    refsOf(friendsOf(uid)),
    refsOf(blockList(uid)),
    refsOf(blocksOn(uid)),
    mine("purchases"),
    mine("reports", "reporterId"),
    mine("reports", "targetUserId"),
    ...owned.map((name) => mine(name)),
  ]);
  // 결제와 신고 기록은 남기고 누구인지만 지운다. 지우면 같은 영수증을 다시 쓸 수 있다
  await eachDoc(purchases, (batch, ref) => batch.update(ref, { uid: null }));
  await eachDoc(reports, (batch, ref) => batch.update(ref, { reporterId: null }));
  await eachDoc(reported, (batch, ref) => batch.update(ref, { targetUserId: null }));
  await deleteAll([
    ...lists.flat(),
    ...blocks,
    ...blockedBy,
    ...friends.flatMap((ref) => [ref, friendsOf(ref.id).doc(uid)]),
    prefsDoc(uid),
    userDoc(uid),
  ]);
  await auth.deleteUser(uid);
  return { deleted: true as const };
}
