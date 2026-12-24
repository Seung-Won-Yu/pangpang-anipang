import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import { previousDayKey } from "@/lib/calendar";
import { STREAK_GIFT_DAYS, type DailyMission } from "@/lib/liveOps/missions";
import type { MatchMode } from "@/lib/matchSession";
import type { Animal } from "./engine";
import {
  MAX_CHARACTER_LEVEL,
  type AuthProviderId,
  type CharacterId,
  type PlayerProfile,
} from "@/lib/player";

export const GAME_SECONDS = 60;
const FEVER_DURATION_MS = 5000;
/** 피버 칸 수. 셋을 이으면 반 칸, 넷 이상이나 두 줄을 한꺼번에 이으면 두 칸이 찬다 */
export const FEVER_CELLS = 5;
export const FEVER_STEP = 0.5;
export const FEVER_GOOD_STEP = 2;
/** 잘 고른 매치 하나의 점수. 콤보가 길수록 커진다 */
const SKILL_BASE = 1800;
const SKILL_RATE = 760;
/** 온라인이 꺼져 있으면 60초 판은 마음껏 한다. 하트는 월드와 대전에만 쓴다 */
export const needsHeart = (mode: MatchMode) => isFirebaseConfigured || mode !== "rush";
export const CLAW_GAUGE_PER_CELL = 5;
export const CLAW_GAUGE_SPECIAL_BONUS = 10;
export const MAX_CLAWS = 3;
export const NICKNAME_KEY = "anipang-player-name";
export const ONBOARDING_KEY = "anipang-onboarding-seen";
const PROGRESS_KEY = "anipang-progress-v1";
export const BEST_KEY = "anipang-best";
/** 최고 기록을 세운 판의 초별 점수. 예전 기록에는 없으며, 없으면 비교 표시만 생략된다. */
const PACE_KEY = "anipang-best-pace-v1";
export const XP_PER_LEVEL = 1200;

const numberFormatter = new Intl.NumberFormat("en-US");

const SHORT = new Intl.NumberFormat("ko-KR", { notation: "compact" });
/** 좁은 표시줄에 넣는 수. 만부터는 '1.2만'처럼 줄인다. */
export const shortNumber = (value: number) =>
  value < 10_000 ? formatNumber(value) : SHORT.format(value);

export function formatNumber(value: number) {
  return numberFormatter.format(Math.round(value));
}

/** 다음 매치까지 기다려 주는 시간. 콤보가 길어질수록 조금씩 빡빡해진다. */
export function comboWindowMs(combo: number) {
  // 막 시작한 콤보는 더 기다려 준다. 천천히 고르는 사람도 콤보를 이을 수 있게 하려는 것이다
  return combo < 30 ? 5000 - combo * 83 : Math.max(1500, 4000 - combo * 50);
}

/**
 * 콤보 배수. 15콤보까지는 1씩 그대로 오르고 그 뒤로는 완만해진다.
 * 블록이 터지는 동안에도 밀 수 있게 되면서 콤보가 길어져도 예전 기록과 점수대가 맞게 하려는 것이다.
 */
export function comboPower(combo: number) {
  return combo <= 15 ? combo - 1 : 14 + 6 * Math.log(1 + (combo - 15) / 6);
}

/** 잘 고른 매치 하나, 또는 마지막 뽑기까지 남긴 특수 인형 하나의 점수 */
export const skillScore = (combo: number) =>
  SKILL_BASE + SKILL_RATE * comboPower(Math.max(1, combo));

/** 콤보가 이 수에 닿을 때마다 얹어 주는 점수 */
export function comboBonus(combo: number) {
  if (combo === 3) return 700;
  if (combo === 5) return 1400;
  if (combo === 8) return 2600;
  return combo > 8 && combo % 3 === 0 ? 1800 : 0;
}

export interface RunStats {
  matchedCells: number;
  specialTriggers: number;
  specialCreates: number;
  smileCreates: number;
  missionBonus: number;
  /** 동물마다 뽑은 수 */
  haul: Record<Animal, number>;
}
type MissionMetric =
  | "matchedCells"
  | "smileCreates"
  | "feverCount"
  | "maxCombo"
  | "specialTriggers";
export interface Mission {
  id: string;
  title: string;
  metric: MissionMetric;
  goal: number;
  bonus: number;
}
export interface ProgressProfile {
  level: number;
  xp: number;
  stars: number;
  streak: number;
  lastDailyKey: string;
  completedDailyKeys: string[];
}
export interface RewardSummary {
  xp: number;
  stars: number;
  dailyCompleted: boolean;
  streak: number;
  /** 도전을 일주일 이어 해머를 받는지 */
  streakGift: boolean;
  leveledUp: boolean;
  unlockedClaw: boolean;
}

export type LobbyRoute =
  | "home"
  | "profile"
  | "world"
  | "daily"
  | "pass"
  | "shop"
  | "collection"
  | "social";

export const accountProviderLabels: Record<AuthProviderId, string> = {
  anonymous: "게스트",
  "google.com": "Google",
  "apple.com": "Apple",
  "oidc.kakao": "Kakao",
};

export type BoosterKey = "hint" | "shuffle" | "timePlus" | "hammer";
export type RunBoosters = Record<BoosterKey, number>;

interface OnboardingStep {
  title: string;
  detail: string;
  tips: string[];
}

const beginnerMissionPool: Mission[] = [
  {
    id: "clear-20",
    title: "인형 20개 뽑기",
    metric: "matchedCells",
    goal: 20,
    bonus: 1800,
  },
  {
    id: "combo-3",
    title: "3콤보 잇기",
    metric: "maxCombo",
    goal: 3,
    bonus: 2200,
  },
  {
    id: "smile-1",
    title: "웃는 인형 1개 만들기",
    metric: "smileCreates",
    goal: 1,
    bonus: 2500,
  },
];

const missionPool: Mission[] = [
  {
    id: "smile-4",
    title: "웃는 인형 4개 만들기",
    metric: "smileCreates",
    goal: 4,
    bonus: 4500,
  },
  {
    id: "fever-3",
    title: "피버 세 번 켜기",
    metric: "feverCount",
    goal: 3,
    bonus: 4000,
  },
  {
    id: "combo-20",
    title: "20콤보 잇기",
    metric: "maxCombo",
    goal: 20,
    bonus: 4000,
  },
  {
    id: "special-6",
    title: "특수 인형 6번 쓰기",
    metric: "specialTriggers",
    goal: 6,
    bonus: 3500,
  },
];

export const onboardingSteps: OnboardingStep[] = [
  {
    title: "옆 칸으로 밀어 보세요",
    detail: "같은 동물이 3마리 이상 한 줄로 모이면 터져요.",
    tips: ["다른 인형이 터지는 동안에도 계속 밀 수 있어요"],
  },
  {
    title: "길게 이을 곳을 찾으세요",
    detail:
      "넷 이상 이으면 점수가 크고 피버도 네 배 빨리 차요. 피버 동안은 점수가 두 배, 둘레 인형까지 함께 터져요.",
    tips: ["콤보 막대가 다 줄기 전에 이으면 점수가 점점 커져요"],
  },
  {
    title: "특수 인형을 만드세요",
    detail: "그림처럼 이으면 특수 인형이 나와요. 웃는 인형은 이어서, 캡슐과 집게는 눌러서 써요.",
    tips: ["특수 인형끼리 맞바꾸면 합쳐져서 더 크게 터져요"],
  },
];

export const emptyRunStats = (): RunStats => ({
  matchedCells: 0,
  specialTriggers: 0,
  specialCreates: 0,
  smileCreates: 0,
  missionBonus: 0,
  haul: { puppy: 0, cat: 0, rabbit: 0, bear: 0, panda: 0, chick: 0 },
});

/** 매 판 공짜로 주는 도움 아이템. 가진 아이템보다 먼저 쓴다. */
export const FREE_BOOSTERS: Readonly<RunBoosters> = { hint: 2, shuffle: 1, timePlus: 1, hammer: 0 };

/** 가진 아이템은 종류마다 한 판에 이만큼만 쓴다. 시간 아이템을 쌓아 판을 끝없이 늘리지 못하게 한다. */
export const OWNED_PER_RUN = 2;

/** 대표 동물이 한 판에 주는 도움. 문구는 도감의 능력 설명과 맞춘다. */
export interface RunPerk {
  /** 판을 시작할 때 보여 주는 말 */
  note: string;
  /** 새 콤보가 시작될 때 더해 주는 콤보 */
  startCombo: number;
  /** 콤보를 이을 수 있는 시간의 배수 */
  comboSpan: number;
  /** 매치할 때마다 3초를 더 얻을 확률 */
  luckyTime: number;
  /** 4개를 이었을 때 캡슐이 대신 나올 확률 */
  rainbowChance: number;
  /** 집게가 둘레 8칸도 함께 터뜨린다 */
  wideClaw: boolean;
  /** 집게 게이지가 차는 배수 */
  clawCharge: number;
  feverMs: number;
  /** 피버가 차는 배수 */
  feverCharge: number;
  /** 매치 하나에 피버가 한 번 더 찰 확률 */
  feverLuck: number;
  /** 코인 블록 하나의 점수 */
  coinValue: number;
  /** 코인 블록이 나오는 배수 */
  coinLuck: number;
}

export const NO_PERK: RunPerk = {
  note: "",
  startCombo: 0,
  comboSpan: 1,
  luckyTime: 0,
  rainbowChance: 0,
  wideClaw: false,
  clawCharge: 1,
  feverMs: FEVER_DURATION_MS,
  feverCharge: 1,
  feverLuck: 0,
  coinValue: 200,
  coinLuck: 1,
};
export const MAX_LUCKY_TIMES = 2;

interface PerkGrowth {
  /** 레벨마다 달라지는 수치의 이름과 값. 도감에 그대로 보여 준다. */
  label: string;
  value: (step: number) => string;
  /** step은 레벨 1에서 0이고 레벨이 오를 때마다 1씩 커진다 */
  perk: (step: number) => Partial<RunPerk>;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
const seconds = (ms: number) => `${ms / 1000}초`;

const PERK_GROWTH: Record<CharacterId, PerkGrowth> = {
  puppy: {
    label: "3초를 더할 확률",
    value: (step) => percent(0.03 + 0.01 * step),
    perk: (step) => ({ note: "가끔 3초를 더해 줘요", luckyTime: 0.03 + 0.01 * step }),
  },
  cat: {
    label: "콤보를 잇는 시간",
    value: (step) => percent(1 + 0.04 * step),
    perk: (step) => ({ note: "콤보가 3부터 시작해요", startCombo: 2, comboSpan: 1 + 0.04 * step }),
  },
  rabbit: {
    label: "4개를 이으면 캡슐",
    value: (step) => percent(0.3 + 0.1 * step),
    perk: (step) => ({ note: "캡슐이 더 자주 나와요", rainbowChance: 0.3 + 0.1 * step }),
  },
  bear: {
    label: "집게가 차는 속도",
    value: (step) => percent(1 + 0.2 * step),
    perk: (step) => ({ note: "집게가 더 넓게 집어요", wideClaw: true, clawCharge: 1 + 0.2 * step }),
  },
  panda: {
    label: "피버 시간",
    value: (step) => seconds(FEVER_DURATION_MS + 1500 + 100 * step),
    perk: (step) => ({
      note: "피버가 더 오래 이어져요",
      feverMs: FEVER_DURATION_MS + 1500 + 100 * step,
    }),
  },
  chick: {
    label: "피버가 한 번 더 찰 확률",
    value: (step) => percent(0.03 * step),
    perk: (step) => ({
      note: "피버가 더 빨리 차요",
      feverCharge: 1.35,
      feverLuck: 0.03 * step,
    }),
  },
};

const perkStep = (level: number) => Math.min(MAX_CHARACTER_LEVEL, Math.max(1, level)) - 1;

/** 대표 동물과 그 레벨로 이번 판의 도움을 정한다. */
export function runPerk(animal: CharacterId, level = 1): RunPerk {
  return { ...NO_PERK, ...PERK_GROWTH[animal].perk(perkStep(level)) };
}

/** 도감에 보여 줄 레벨 효과. 더 오를 레벨이 없으면 next가 없다. */
export function perkGrowth(animal: CharacterId, level = 1) {
  const { label, value } = PERK_GROWTH[animal];
  const step = perkStep(level);
  return {
    label,
    now: value(step),
    next: step + 1 < MAX_CHARACTER_LEVEL ? value(step + 1) : null,
  };
}

function progressLevelFromXp(xp: number) {
  return Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1;
}

function emptyProgress(): ProgressProfile {
  return {
    level: 1,
    xp: 0,
    stars: 0,
    streak: 0,
    lastDailyKey: "",
    completedDailyKeys: [],
  };
}

export function normalizeProgress(raw: Partial<ProgressProfile> | null): ProgressProfile {
  if (!raw) return emptyProgress();
  const xp = Math.max(0, Math.floor(Number(raw.xp) || 0));
  const stars = Math.max(0, Math.floor(Number(raw.stars) || 0));
  const streak = Math.max(0, Math.floor(Number(raw.streak) || 0));
  const completedDailyKeys = Array.isArray(raw.completedDailyKeys)
    ? raw.completedDailyKeys.filter((key): key is string => typeof key === "string").slice(-21)
    : [];

  return {
    level: progressLevelFromXp(xp),
    xp,
    stars,
    streak,
    lastDailyKey: typeof raw.lastDailyKey === "string" ? raw.lastDailyKey : "",
    completedDailyKeys,
  };
}

export function loadProgress() {
  try {
    return normalizeProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null"));
  } catch {
    return emptyProgress();
  }
}

export function loadPace(best: number): number[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PACE_KEY) || "null");
    // 다른 기기에서 더 높은 기록을 세웠다면 이 기기의 초별 점수는 비교 대상이 아니다
    return Math.round(saved?.score) === best && Array.isArray(saved.trail) ? saved.trail : null;
  } catch {
    return null;
  }
}

export function savePace(score: number, trail: number[]) {
  localStorage.setItem(PACE_KEY, JSON.stringify({ score, trail }));
}

export function saveProgress(progress: ProgressProfile) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
}

export function hasProfileProgress(profile: PlayerProfile) {
  return (
    profile.xp > 0 ||
    profile.stars > 0 ||
    profile.streak > 0 ||
    profile.completedDailyKeys.length > 0 ||
    profile.totalPlays > 0
  );
}

export function progressFromPlayer(profile: PlayerProfile) {
  return normalizeProgress({
    level: profile.level,
    xp: profile.xp,
    stars: profile.stars,
    streak: profile.streak,
    lastDailyKey: profile.lastDailyKey,
    completedDailyKeys: profile.completedDailyKeys,
  });
}

export function levelProgressPercent(progress: ProgressProfile) {
  return Math.min(100, Math.round(((progress.xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100));
}

/** 집게와 보너스 인형은 세 판을 하면 열린다. 예전 기록은 레벨로도 인정한다 */
export const clawOpen = (level: number, plays: number) => level >= 3 || plays >= 3;

function dailyQuestValue(
  quest: DailyMission,
  finalScore: number,
  finalMaxCombo: number,
  finalFeverCount: number,
  stats: RunStats,
) {
  if (quest.metric === "score") return finalScore;
  if (quest.metric === "maxCombo") return finalMaxCombo;
  if (quest.metric === "feverCount") return finalFeverCount;
  return stats.specialTriggers;
}

/** 어제나 오늘까지 이어진 날 수. 하루라도 빠졌으면 0 */
export const liveStreak = ({ streak, lastDailyKey }: ProgressProfile, dayKey: string) =>
  lastDailyKey === dayKey || lastDailyKey === previousDayKey(dayKey) ? streak : 0;

export function resolveRunReward(
  finalScore: number,
  finalMaxCombo: number,
  finalFeverCount: number,
  stats: RunStats,
  completedMission: boolean,
  quest: DailyMission,
  progress: ProgressProfile,
  dayKey: string,
  /** 이 판 전까지 한 판 수 */
  plays: number,
): { profile: ProgressProfile; summary: RewardSummary } {
  if (finalScore <= 0) {
    return {
      profile: progress,
      summary: {
        xp: 0,
        stars: 0,
        dailyCompleted: false,
        streak: progress.streak,
        streakGift: false,
        leveledUp: false,
        unlockedClaw: false,
      },
    };
  }

  // 점수는 빠르기에 따라 수십 배로 벌어진다. 제곱근으로 줄여야 누구나 비슷한 날 수에 다음 보상을 만난다
  const root = Math.sqrt(finalScore);
  const baseXp = 150 + Math.floor(root / 2) + finalFeverCount * 10 + (completedMission ? 40 : 0);
  let stars = Math.max(5, Math.floor(root / 12) + stats.specialCreates);
  const completedKeys = new Set(progress.completedDailyKeys);
  const dailyCompleted =
    !completedKeys.has(dayKey) &&
    dailyQuestValue(quest, finalScore, finalMaxCombo, finalFeverCount, stats) >= quest.goal;
  let streak = progress.streak;

  if (dailyCompleted) {
    streak = progress.lastDailyKey === previousDayKey(dayKey) ? progress.streak + 1 : 1;
    stars += quest.rewardStars;
    completedKeys.add(dayKey);
  }

  const nextXp = progress.xp + baseXp;
  const nextLevel = progressLevelFromXp(nextXp);
  const profile = normalizeProgress({
    ...progress,
    level: nextLevel,
    xp: nextXp,
    stars: progress.stars + stars,
    streak,
    lastDailyKey: dailyCompleted ? dayKey : progress.lastDailyKey,
    completedDailyKeys: [...completedKeys].sort().slice(-21),
  });

  return {
    profile,
    summary: {
      xp: baseXp,
      stars,
      dailyCompleted,
      streak: profile.streak,
      streakGift: dailyCompleted && streak % STREAK_GIFT_DAYS === 0,
      leveledUp: nextLevel > progress.level,
      unlockedClaw: !clawOpen(progress.level, plays) && clawOpen(nextLevel, plays + 1),
    },
  };
}

export function createRunId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function pickMission(progress?: ProgressProfile) {
  const pool = progress && progress.level <= 2 ? beginnerMissionPool : missionPool;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function missionProgress(
  mission: Mission,
  stats: RunStats,
  feverCount: number,
  maxCombo: number,
) {
  if (mission.metric === "matchedCells") return stats.matchedCells;
  if (mission.metric === "feverCount") return feverCount;
  if (mission.metric === "maxCombo") return maxCombo;
  return stats[mission.metric];
}

/** 친구 코드·복원 코드에 쓰는 글자만 대문자로 남긴다. */
export function codeOnly(value: string) {
  return value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** 받침에 맞는 조사를 붙인다. josa("초코단", "을", "를") → "초코단을" */
export function josa(word: string, closed: string, open: string) {
  const code = word.charCodeAt(word.length - 1);
  const ends =
    code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 > 0 : /[013678lmnr]$/i.test(word);
  return word + (ends ? closed : open);
}

export function vipStatusLabel(vipUntil = 0) {
  const daysLeft = Math.ceil((vipUntil - Date.now()) / 86400000);
  return daysLeft > 0 ? `VIP D-${daysLeft}` : "VIP 미가입";
}

export function formatHeartWait(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
