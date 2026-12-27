import { clampInt, tierFromRp, type CharacterId, type PlayerProfile } from "./player.js";

/** 연습 상대의 세기. 내 최근 점수에 rate를 곱한 만큼 낸다 */
export type RivalLevel = "easy" | "normal" | "hard";

export interface Rival {
  level: RivalLevel;
  label: string;
  nickname: string;
  animal: CharacterId;
  /** 넘어야 이기는 점수 */
  score: number;
  /** 이기면 받는 것 */
  win: { rp: number; stars: number };
}

const LEVELS = {
  easy: { label: "쉬움", nickname: "삐약", animal: "chick", rate: 0.85, win: 14, lose: -12 },
  normal: { label: "보통", nickname: "모모", animal: "rabbit", rate: 1, win: 24, lose: -14 },
  hard: { label: "어려움", nickname: "판다킹", animal: "panda", rate: 1.15, win: 38, lose: -14 },
} as const;
const WIN_STARS: Record<RivalLevel, number> = { easy: 15, normal: 30, hard: 60 };
const LOSE_STARS = 5;

const RECENT_COUNT = 10;
/** 아직 한 판도 하지 않은 사람에게 맞춘 점수 */
const FIRST_SCORE = 40_000;

export const recentScores = (raw: unknown): number[] =>
  Array.isArray(raw) ? raw.filter((score) => Number.isFinite(score) && score > 0) : [];

/** 연습 상대의 세기를 맞출 때 쓰는 최근 점수. 규칙이 다른 월드 판은 넣지 않는다. */
export const addRecent = (recent: number[], score: number) =>
  [...recent, score].slice(-RECENT_COUNT);

/**
 * 내 실력. 최근 판의 가운데 값이라 한 번 잘한 판에 휘둘리지 않는다.
 * 일부러 못한 판으로 상대를 약하게 만들지 못하게 최고 점수의 일부를 바닥으로 둔다.
 */
function usualScore(profile: PlayerProfile, recent: number[]) {
  if (!recent.length && !profile.totalPlays) return FIRST_SCORE;
  const scores = [...recent].sort((a, b) => a - b);
  const middle = (scores[(scores.length - 1) >> 1] + scores[scores.length >> 1]) / 2;
  return Math.max(
    scores.length ? middle : profile.totalScore / profile.totalPlays,
    profile.bestScore * 0.4,
  );
}

/** 고를 수 있는 연습 상대 셋. */
export function rivalsFor(profile: PlayerProfile, recent: number[]): Rival[] {
  const usual = usualScore(profile, recent);
  return (Object.keys(LEVELS) as RivalLevel[]).map((level) => {
    const { rate, win, label, nickname, animal } = LEVELS[level];
    return {
      level,
      label,
      nickname,
      animal,
      score: Math.max(3000, Math.round((usual * rate) / 1000) * 1000),
      win: { rp: win, stars: WIN_STARS[level] },
    };
  });
}

/** 겨룰 상대를 부른다. 알려 준 점수에서 조금 흔들려야 끝까지 모른다. */
export function callRival(
  profile: PlayerProfile,
  recent: number[],
  level: RivalLevel,
  random: number,
): Rival {
  const rival = rivalsFor(profile, recent).find((item) => item.level === level)!;
  return { ...rival, score: Math.round(rival.score * (0.94 + random * 0.12)) };
}

export const isRivalLevel = (value: unknown): value is RivalLevel =>
  typeof value === "string" && Object.hasOwn(LEVELS, value);

export interface VersusResult {
  won: boolean;
  rpDelta: number;
  stars: number;
  score: number;
  rival: Rival;
}

/** 대전 결과. 도중에 나갔거나 한 점도 못 내면 진 것이고 위로 별도 없다. */
export function settleVersus(profile: PlayerProfile, rival: Rival, score: number) {
  const won = score >= rival.score;
  const rpDelta = LEVELS[rival.level][won ? "win" : "lose"];
  const stars = won ? WIN_STARS[rival.level] : score > 0 ? LOSE_STARS : 0;
  const rp = clampInt(profile.rp + rpDelta, profile.rp, 0, 999_999);
  const result: VersusResult = { won, rpDelta, stars, score, rival };
  return {
    profile: { ...profile, rp, tier: tierFromRp(rp), stars: profile.stars + stars },
    result,
  };
}
