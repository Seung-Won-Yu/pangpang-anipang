import { previousDayKey } from "./calendar.js";
import { clampInt, type PlayerProfile } from "./player.js";

/** 끝난 한 판에서 기록에 남기는 값 */
export interface RunRecord {
  score: number;
  matchedCells: number;
  maxCombo: number;
  specialTriggers: number;
  feverCount: number;
}

export const XP_PER_LEVEL = 1200;
export const levelFromXp = (xp: number) => Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1;

/**
 * 한 판의 보상. 점수는 빠르기에 따라 수십 배로 벌어진다.
 * 제곱근으로 줄여야 누구나 비슷한 날 수에 다음 보상을 만난다.
 */
export function runReward(run: {
  score: number;
  feverCount: number;
  /** 만든 특수 인형 수 */
  specialCreates: number;
  /** 판마다 하나씩 주는 미션을 해냈는지 */
  missionDone: boolean;
}) {
  if (run.score <= 0) return { xp: 0, stars: 0 };
  const root = Math.sqrt(run.score);
  return {
    xp: 150 + Math.floor(root / 2) + run.feverCount * 10 + (run.missionDone ? 40 : 0),
    stars: Math.max(5, Math.floor(root / 12) + run.specialCreates),
  };
}

type Daily = Pick<PlayerProfile, "streak" | "lastDailyKey" | "completedDailyKeys">;

/** 오늘의 도전을 해낸 기록을 남긴다. 어제도 했으면 연속 기록이 하루 늘어난다. */
export function completeDaily(daily: Daily, today: string): Daily {
  if (daily.completedDailyKeys.includes(today) || (daily.lastDailyKey ?? "") > today) return daily;
  return {
    streak: daily.lastDailyKey === previousDayKey(today) ? daily.streak + 1 : 1,
    lastDailyKey: today,
    completedDailyKeys: [...daily.completedDailyKeys, today].sort().slice(-31),
  };
}

/** 한 판의 기록을 프로필에 더한다. 규칙이 다른 월드 판은 최고 기록에 넣지 않는다. */
export function addRun(profile: PlayerProfile, run: RunRecord, ranked: boolean): PlayerProfile {
  const { mainCharacter: main, characterPlays, characterAffinity } = profile;
  const score = clampInt(run.score);
  return {
    ...profile,
    bestScore: ranked ? Math.max(profile.bestScore, score) : profile.bestScore,
    totalScore: profile.totalScore + score,
    totalPlays: profile.totalPlays + 1,
    totalMatches: profile.totalMatches + clampInt(run.matchedCells),
    maxCombo: Math.max(profile.maxCombo, clampInt(run.maxCombo)),
    totalSpecials: profile.totalSpecials + clampInt(run.specialTriggers),
    characterPlays: { ...characterPlays, [main]: (characterPlays[main] || 0) + 1 },
    characterAffinity: {
      ...characterAffinity,
      [main]: (characterAffinity[main] || 0) + Math.max(1, Math.floor(score / 5000)),
    },
  };
}
