import { isFirebaseConfigured, isOnline, useFirebaseFunctions } from "./firebaseConfig";
import { createMatchSeed, type MatchStartResult } from "./matchSession";
import {
  persistPlayerProfile,
  type CharacterId,
  type PlayerProfile,
  type PlayerTier,
} from "./player";

const LOCAL_VERSUS_KEY = "ani-pang-versus-sessions";

interface VersusOpponent {
  id: string;
  nickname: string;
  animal: CharacterId;
  rp: number;
  scoreTarget: number;
  isBot: boolean;
}

/** 연습 상대의 세기. 내 최근 점수에 rate를 곱한 만큼 낸다 */
export type RivalLevel = "easy" | "normal" | "hard";
const LEVELS: Record<
  RivalLevel,
  { rate: number; win: number; lose: number; stars: number; label: string }
> = {
  easy: { rate: 0.85, win: 14, lose: -12, stars: 15, label: "쉬움" },
  normal: { rate: 1, win: 24, lose: -14, stars: 30, label: "보통" },
  hard: { rate: 1.15, win: 38, lose: -14, stars: 60, label: "어려움" },
};

export interface Rival {
  level: RivalLevel;
  label: string;
  opponent: VersusOpponent;
  /** 이기면 받는 것 */
  win: { rp: number; stars: number };
}

export interface VersusQueueResult {
  /** 연습 상대와 겨룰 때만 있다 */
  level?: RivalLevel;
  match: MatchStartResult;
  opponent: VersusOpponent;
  startsAtMs: number;
}

type VersusOutcome = "win" | "lose";

export interface VersusFinishResult {
  result: VersusOutcome;
  rpDelta: number;
  rewards: {
    stars: number;
  };
  playerScore: number;
  opponentScore: number;
  opponent: VersusOpponent;
  profile: PlayerProfile;
}

interface StoredVersusSession {
  level?: RivalLevel;
  matchId: string;
  opponent: VersusOpponent;
  startedAtMs: number;
  startsAtMs: number;
}

const RECENT_PREFIX = "ani-pang-recent-scores";
const RECENT_COUNT = 10;
/** 아직 한 판도 하지 않은 사람에게 맞춘 점수 */
const FIRST_SCORE = 40000;

const localBots: Record<RivalLevel, Omit<VersusOpponent, "scoreTarget">> = {
  easy: { id: "bot-chick", nickname: "삐약", animal: "chick", rp: 860, isBot: true },
  normal: { id: "bot-momo", nickname: "모모", animal: "rabbit", rp: 1120, isBot: true },
  hard: { id: "bot-pang", nickname: "판다킹", animal: "panda", rp: 1320, isBot: true },
};

const recentKey = (profile: PlayerProfile) => `${RECENT_PREFIX}:${profile.uid}`;

function recentScores(profile: PlayerProfile): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(recentKey(profile)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((score) => Number.isFinite(score) && score > 0) : [];
  } catch {
    return [];
  }
}

/** 연습 상대의 세기를 맞출 때 쓰는 최근 점수. 규칙이 다른 월드 판은 넣지 않는다. */
export function recordRecentScore(profile: PlayerProfile, score: number) {
  const next = [...recentScores(profile), score].slice(-RECENT_COUNT);
  localStorage.setItem(recentKey(profile), JSON.stringify(next));
}

/**
 * 내 실력. 최근 판의 가운데 값이라 한 번 잘한 판에 휘둘리지 않는다.
 * 일부러 못한 판으로 상대를 약하게 만들지 못하게 최고 점수의 일부를 바닥으로 둔다.
 */
function usualScore(profile: PlayerProfile) {
  const scores = recentScores(profile).sort((a, b) => a - b);
  const middle = (scores[(scores.length - 1) >> 1] + scores[scores.length >> 1]) / 2;
  if (!scores.length && !profile.totalPlays) return FIRST_SCORE;
  return Math.max(
    scores.length ? middle : profile.totalScore / profile.totalPlays,
    profile.bestScore * 0.4,
  );
}

/** 고를 수 있는 연습 상대 셋. */
export function localRivals(profile: PlayerProfile): Rival[] {
  const usual = usualScore(profile);
  return (Object.keys(LEVELS) as RivalLevel[]).map((level) => {
    const { rate, win, stars, label } = LEVELS[level];
    const scoreTarget = Math.max(3000, Math.round((usual * rate) / 1000) * 1000);
    return {
      level,
      label,
      opponent: { ...localBots[level], scoreTarget },
      win: { rp: win, stars },
    };
  });
}

async function callVersusFunction<Input, Output>(name: string, data: Input) {
  if (!isFirebaseConfigured || !useFirebaseFunctions) return null;
  const [functionsApi, firebase] = await Promise.all([
    import("firebase/functions"),
    import("./firebase"),
  ]);
  if (!firebase.firebaseApp || !firebase.auth?.currentUser) return null;
  const fn = functionsApi.httpsCallable<Input, Output>(
    functionsApi.getFunctions(firebase.firebaseApp),
    name,
  );
  const result = await fn(data);
  return result.data;
}

function readLocalSessions(): StoredVersusSession[] {
  try {
    const raw = localStorage.getItem(LOCAL_VERSUS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredVersusSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSession(session: StoredVersusSession) {
  const previous = readLocalSessions().filter((item) => item.matchId !== session.matchId);
  localStorage.setItem(LOCAL_VERSUS_KEY, JSON.stringify([...previous, session].slice(-20)));
}

function removeLocalSession(matchId: string) {
  localStorage.setItem(
    LOCAL_VERSUS_KEY,
    JSON.stringify(readLocalSessions().filter((item) => item.matchId !== matchId)),
  );
}

function clampInt(value: unknown, fallback = 0, min = 0, max = 99999999) {
  const next = Math.round(Number(value));
  if (!Number.isFinite(next)) return fallback;
  return Math.min(max, Math.max(min, next));
}

function tierFromRp(rp: number): PlayerTier {
  if (rp >= 2600) return "DIAMOND";
  if (rp >= 2100) return "PLATINUM";
  if (rp >= 1600) return "GOLD";
  if (rp >= 1200) return "SILVER";
  return "BRONZE";
}

function randomId(prefix: string) {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${id}`;
}

export async function queueVersus(
  profile: PlayerProfile,
  level: RivalLevel = "normal",
): Promise<VersusQueueResult> {
  if (isOnline(profile)) {
    const result = await callVersusFunction<Record<string, never>, VersusQueueResult>(
      "queueVersus",
      {},
    );
    if (result) return result;
  }

  const matchId = randomId("local-versus");
  const startedAtMs = Date.now();
  const rival = localRivals(profile).find((item) => item.level === level)!.opponent;
  // 알려 준 점수에서 조금 흔들려야 끝까지 모른다
  const scoreTarget = Math.round(rival.scoreTarget * (0.94 + Math.random() * 0.12));
  const opponent = { ...rival, scoreTarget };
  const session: StoredVersusSession = {
    level,
    matchId,
    opponent,
    startedAtMs,
    startsAtMs: startedAtMs + 800,
  };
  writeLocalSession(session);

  return {
    level,
    match: {
      matchId,
      mode: "versus",
      seed: createMatchSeed(matchId),
      startedAtMs,
      savedOnline: false,
    },
    opponent,
    startsAtMs: session.startsAtMs,
  };
}

export async function finishVersus(
  profile: PlayerProfile,
  matchId: string,
  playerScore: number,
): Promise<VersusFinishResult> {
  if (isOnline(profile)) {
    const result = await callVersusFunction<{ matchId: string }, VersusFinishResult>(
      "finishVersus",
      { matchId },
    );
    if (result) return result;
  }

  const session = readLocalSessions().find((item) => item.matchId === matchId);
  if (!session) throw new Error("대전 세션을 찾지 못했어요.");

  const score = clampInt(playerScore, 0, 0, 9999999);
  const opponentScore = clampInt(session.opponent.scoreTarget, 0, 0, 9999999);
  const result: VersusOutcome = score >= opponentScore ? "win" : "lose";
  const prize = LEVELS[session.level ?? "normal"];
  const rpDelta = prize[result];
  // 도중에 나가면 0점으로 진 것이고 위로 별도 없다
  const stars = result === "win" ? prize.stars : score > 0 ? 5 : 0;
  const rp = clampInt(profile.rp + rpDelta, profile.rp, 0, 999999);
  const nextProfile: PlayerProfile = {
    ...profile,
    rp,
    tier: tierFromRp(rp),
    stars: profile.stars + stars,
  };
  await persistPlayerProfile(nextProfile);
  removeLocalSession(matchId);

  return {
    result,
    rpDelta,
    rewards: { stars },
    playerScore: score,
    opponentScore,
    opponent: session.opponent,
    profile: nextProfile,
  };
}
