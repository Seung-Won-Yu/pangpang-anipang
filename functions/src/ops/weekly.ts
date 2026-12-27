import { db, serverNow } from "../core/firebase.js";
import { banDoc, isBanned } from "../core/guards.js";
import { userDoc } from "../core/players.js";
import { getWeekKey } from "../shared/calendar.js";

/** 한 주 순위표의 위쪽 이만큼에게 별을 준다 */
const TOP_RATE = 0.3;
const MAX_WINNERS = 1000;

const starsFor = (rank: number, total: number) =>
  rank === 1 ? 500 : rank / total <= 0.1 ? 250 : 120;

/** 한 주의 보상을 받았다는 표시 */
export const rewardDoc = (week: string, uid: string) => db.doc(`weeklyRewards/${week}_${uid}`);

/**
 * 끝난 주의 순위 보상을 준다. 여러 번 돌려도 한 사람은 한 주에 한 번만 받으므로,
 * 도중에 멈추면 다시 돌리면 된다.
 */
export async function settleWeek(week = getWeekKey(Date.now() - 7 * 86_400_000)) {
  const board = db.collection("scores").where("period", "==", week);
  const total = (await board.count().get()).data().count;
  if (!total) return { week, total, paid: 0 };
  const winners = await board
    .orderBy("score", "desc")
    .limit(Math.min(MAX_WINNERS, Math.ceil(total * TOP_RATE)))
    .get();
  let paid = 0;
  for (const [index, row] of winners.docs.entries()) {
    const uid = String(row.data().uid);
    const stars = starsFor(index + 1, total);
    const receipt = rewardDoc(week, uid);
    paid += await db.runTransaction(async (tx) => {
      const [seen, user, ban] = await tx.getAll(receipt, userDoc(uid), banDoc(uid));
      if (seen.exists || !user.exists || isBanned(ban.data())) return 0;
      tx.update(user.ref, { stars: (Number(user.data()?.stars) || 0) + stars });
      tx.create(receipt, { uid, week, rank: index + 1, stars, createdAt: serverNow() });
      return 1;
    });
  }
  return { week, total, paid };
}
