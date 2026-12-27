import { randomCode } from "../core/crypto.js";
import { toMillis } from "../core/documents.js";
import { db, serverNow } from "../core/firebase.js";
import { blockDoc, denyIfBlocked, limitRate, requireGoodStanding } from "../core/guards.js";
import { deny, docId, text, type Input } from "../core/input.js";
import { userDoc } from "../core/players.js";
import type { Friends } from "../shared/api.js";
import { clampInt, isCharacterId, sanitizeNickname } from "../shared/player.js";

const MAX_FRIENDS = 100;
const ONLINE_MS = 5 * 60_000;
const CODE_LENGTH = 6;

const friendList = (uid: string) => db.collection(`friends/${uid}/items`);

export const friendIds = async (uid: string) =>
  (await friendList(uid).limit(MAX_FRIENDS).get()).docs.map(({ id }) => id);

/** 친구에게 알려 주는 코드. 한 번 만들면 계정을 지울 때까지 그대로다. */
async function friendCode(uid: string): Promise<string> {
  const saved = (await userDoc(uid).get()).data()?.friendCode;
  if (typeof saved === "string") return saved;
  for (let tries = 0; tries < 5; tries++) {
    const code = randomCode(CODE_LENGTH);
    const made = await db.runTransaction(async (tx) => {
      const [user, taken] = await tx.getAll(userDoc(uid), db.doc(`friendCodes/${code}`));
      if (!user.exists) deny("failed-precondition", "기록을 먼저 불러와 주세요.");
      const now = user.data()?.friendCode;
      if (typeof now === "string") return now;
      if (taken.exists) return null;
      tx.set(taken.ref, { uid });
      tx.update(user.ref, { friendCode: code });
      return code;
    });
    if (made) return made;
  }
  return deny("unavailable", "친구 코드를 만들지 못했어요. 다시 해 주세요.");
}

export async function getFriends(uid: string): Promise<Friends> {
  await requireGoodStanding(uid);
  const [code, ids, blocks] = await Promise.all([
    friendCode(uid),
    friendIds(uid),
    db.collection(`userBlocks/${uid}/items`).limit(MAX_FRIENDS).get(),
  ]);
  const everyone = [...ids, ...blocks.docs.map(({ id }) => id)];
  const people = everyone.length ? await db.getAll(...everyone.map(userDoc)) : [];
  const known = people.map((person) => ({ id: person.id, data: person.data() }));
  return {
    code,
    friends: known.slice(0, ids.length).flatMap(({ id, data }) =>
      data
        ? [
            {
              id,
              nickname: sanitizeNickname(data.nickname),
              animal: isCharacterId(data.mainCharacter) ? data.mainCharacter : "puppy",
              bestScore: clampInt(data.bestScore),
              online: Date.now() - (toMillis(data.updatedAt) ?? 0) < ONLINE_MS,
            },
          ]
        : [],
    ),
    blocked: known
      .slice(ids.length)
      .map(({ id, data }) => ({ id, nickname: sanitizeNickname(data?.nickname) })),
  };
}

/** 코드를 아는 사람끼리는 바로 친구가 된다. 코드를 건네준 것이 허락이다. */
export async function addFriend(uid: string, input: Input) {
  await requireGoodStanding(uid);
  // 여섯 자리 코드를 하나씩 넣어 보며 찾지 못하게 한다
  await limitRate(uid, "friend-code", 20, 60 * 60_000);
  const code = text(input.code, CODE_LENGTH).toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) return deny("invalid-argument", "친구 코드는 여섯 자리예요.");
  const friend = (await db.doc(`friendCodes/${code}`).get()).data()?.uid;
  if (typeof friend !== "string") return deny("not-found", "코드가 맞는지 확인해 주세요.");
  if (friend === uid) return deny("failed-precondition", "내 코드예요. 친구의 코드를 넣어 주세요.");
  await denyIfBlocked(uid, friend);
  const [mine, theirs] = await Promise.all([friendIds(uid), friendIds(friend)]);
  if (!mine.includes(friend) && Math.max(mine.length, theirs.length) >= MAX_FRIENDS)
    return deny("failed-precondition", "친구는 100명까지 할 수 있어요.");
  const batch = db.batch();
  batch.set(friendList(uid).doc(friend), { since: serverNow() });
  batch.set(friendList(friend).doc(uid), { since: serverNow() });
  await batch.commit();
  const next = await getFriends(uid);
  return { ...next, added: next.friends.find(({ id }) => id === friend)?.nickname ?? "친구" };
}

export async function removeFriend(uid: string, input: Input) {
  const friend = docId(input.userId, "친구를");
  const batch = db.batch();
  batch.delete(friendList(uid).doc(friend));
  batch.delete(friendList(friend).doc(uid));
  await batch.commit();
  return getFriends(uid);
}

export async function blockUser(uid: string, input: Input) {
  const target = docId(input.userId, "상대를");
  if (target === uid) return deny("failed-precondition", "나는 차단할 수 없어요.");
  await requireGoodStanding(uid);
  await limitRate(uid, "block", 60, 60 * 60_000);
  await blockDoc(uid, target).set({ blockedUserId: target, createdAt: serverNow() });
  return removeFriend(uid, input);
}

export async function unblockUser(uid: string, input: Input) {
  await blockDoc(uid, docId(input.userId, "상대를")).delete();
  return getFriends(uid);
}

const REASONS = ["cheat", "abuse", "spam", "other"];

export async function reportUser(uid: string, input: Input) {
  const target = docId(input.userId, "상대를");
  if (target === uid) return deny("failed-precondition", "나는 신고할 수 없어요.");
  await requireGoodStanding(uid);
  await limitRate(uid, "report", 10, 60 * 60_000);
  if (!(await userDoc(target).get()).exists) return deny("not-found", "찾을 수 없는 사람이에요.");
  await db.collection("reports").add({
    reporterId: uid,
    targetUserId: target,
    reason: REASONS.includes(String(input.reason)) ? input.reason : "other",
    details: text(input.details, 500),
    status: "open",
    createdAt: serverNow(),
  });
  return { reported: true as const };
}
