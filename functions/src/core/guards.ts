import { toMillis } from "./documents.js";
import { db, serverNow } from "./firebase.js";
import { deny, envList } from "./input.js";

export const requireUid = (uid?: string) => uid ?? deny("unauthenticated", "로그인이 필요해요.");

export function requireAdmin(uid: string) {
  if (!envList("LIVEOPS_ADMIN_UIDS").includes(uid))
    deny("permission-denied", "운영자만 할 수 있어요.");
}

export const banDoc = (uid: string) => db.doc(`moderationBans/${uid}`);

/** 지금 제재 중인지. 기한이 지난 제재는 풀린 것이다. */
export function isBanned(ban?: FirebaseFirestore.DocumentData) {
  if (ban?.active !== true) return false;
  const until = toMillis(ban.expiresAt);
  return !until || until > Date.now();
}

export function denyIfBanned(ban?: FirebaseFirestore.DocumentData) {
  if (!isBanned(ban)) return;
  const reason = typeof ban?.reason === "string" ? ban.reason.slice(0, 80) : "";
  deny("permission-denied", `지금은 이용할 수 없는 계정이에요. ${reason}`.trim());
}

export const requireGoodStanding = async (uid: string) =>
  denyIfBanned((await banDoc(uid).get()).data());

/** 정해진 시간 안에 할 수 있는 횟수를 넘으면 막는다 */
export async function limitRate(uid: string, bucket: string, max: number, windowMs: number) {
  const ref = db.doc(`rateLimits/${uid}_${bucket}`);
  await db.runTransaction(async (tx) => {
    const now = Date.now();
    const saved = (await tx.get(ref)).data();
    const open = saved && now - saved.startedAt < windowMs;
    if (open && saved.count >= max)
      deny("resource-exhausted", "너무 자주 했어요. 잠시 뒤에 다시 해 주세요.");
    tx.set(ref, {
      uid,
      startedAt: open ? saved.startedAt : now,
      count: open ? saved.count + 1 : 1,
      updatedAt: serverNow(),
      expireAt: new Date(now + windowMs + 86_400_000),
    });
  });
}

export const blockDoc = (uid: string, target: string) =>
  db.doc(`userBlocks/${uid}/items/${target}`);

export async function denyIfBlocked(uid: string, target: string) {
  const [mine, theirs] = await db.getAll(blockDoc(uid, target), blockDoc(target, uid));
  if (mine.exists) deny("failed-precondition", "차단한 사람이에요. 차단을 먼저 풀어 주세요.");
  // 상대가 나를 차단했다는 것은 알리지 않는다
  if (theirs.exists) deny("not-found", "찾을 수 없는 사람이에요.");
}
