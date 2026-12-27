import type { Transaction } from "firebase-admin/firestore";
import { db, serverNow } from "../core/firebase.js";
import { requireGoodStanding } from "../core/guards.js";
import { deny, type Input } from "../core/input.js";
import { friendIds } from "../social/friends.js";
import type { LeaderboardEntry } from "../shared/api.js";
import { getTodayKey, getWeekKey } from "../shared/calendar.js";
import type { PlayerProfile } from "../shared/player.js";

const VISIBLE = 50;

/** 순위표 하나에 한 사람은 한 줄이다. period는 날짜(2026-12-27), 주(2026-W52), 전체(all) 중 하나 */
export const scoreDoc = (period: string, uid: string) => db.doc(`scores/${period}_${uid}`);

/** 더 높은 점수일 때만 오늘·이번 주·전체 순위표를 고친다. 읽기는 여기서 모두 끝낸다. */
export async function readyScores(tx: Transaction, uid: string) {
  const today = getTodayKey();
  const week = getWeekKey();
  const boards = [today, week, "all"].map((period) => ({ period, ref: scoreDoc(period, uid) }));
  const saved = await tx.getAll(...boards.map(({ ref }) => ref));
  return (profile: PlayerProfile, run: { score: number; maxCombo: number }) =>
    boards.forEach(({ period, ref }, i) => {
      if (run.score <= (saved[i].data()?.score ?? 0)) return;
      tx.set(ref, {
        uid,
        period,
        nickname: profile.nickname,
        score: run.score,
        maxCombo: run.maxCombo,
        playedAt: serverNow(),
        // 지난 순위표는 정산이 끝난 뒤 저절로 지워지게 한다
        ...(period === "all" ? {} : { expireAt: new Date(Date.now() + 60 * 86_400_000) }),
      });
    });
}

export async function getLeaderboard(uid: string, { scope, audience }: Input) {
  await requireGoodStanding(uid);
  const period = { today: getTodayKey(), weekly: getWeekKey(), all: "all" }[String(scope)];
  if (!period) return deny("invalid-argument", "순위표를 찾지 못했어요.");

  let rows: FirebaseFirestore.DocumentSnapshot[];
  if (audience === "friends") {
    const ids = [uid, ...(await friendIds(uid))];
    rows = await db.getAll(...ids.map((id) => scoreDoc(period, id)));
  } else {
    const top = await db
      .collection("scores")
      .where("period", "==", period)
      .orderBy("score", "desc")
      .limit(VISIBLE)
      .get();
    rows = top.docs;
  }
  const entries: LeaderboardEntry[] = rows.flatMap((row) => {
    const data = row.data();
    if (!data) return [];
    // 다른 사람의 계정 id는 내보내지 않는다
    const { nickname, score, maxCombo } = data;
    return [{ nickname, score, maxCombo, mine: data.uid === uid }];
  });
  return { entries: entries.sort((a, b) => b.score - a.score).slice(0, VISIBLE) };
}
