import { isOnline } from "../firebaseConfig";
import { getTodayKey } from "../calendar";
import {
  type CharacterId,
  type CosmeticId,
  MAX_HEARTS,
  type PlayerProfile,
  persistPlayerProfile,
} from "../player";
import {
  callLiveOpsFunction,
  getFirebaseLiveOpsApi,
  getLiveOpsConfigCached,
  localKey,
  markServerDown,
  parseJson,
} from "./server";

const LOCAL_PASS_PREFIX = "ani-pang-season-pass";

/** 하루 일곱 판이면 보통 빠르기로 한 달에 거의 다 연다 */
const PASS_XP_PER_LEVEL = 2400;

/** 달마다 시즌이 바뀌기 전에 쓰던 패스. 그때 못 받은 보상을 셈할 때만 쓴다 */
const OLD_PASS = { levels: 8, xpPerLevel: 500 };

export interface SeasonCurrent {
  id: string;
  title: string;
  theme: string;
  startsAt: string;
  endsAt: string;
}

export type SeasonPassTrack = "free" | "premium";

export interface SeasonPassReward {
  label: string;
  stars?: number;
  coins?: number;
  hearts?: number;
  inventory?: Partial<PlayerProfile["inventory"]>;
  character?: CharacterId;
  cosmetic?: CosmeticId;
}

export interface SeasonPassTier {
  level: number;
  free: SeasonPassReward;
  /** 결제가 열린 곳에서만 보인다 */
  premium?: SeasonPassReward;
  unlocked: boolean;
  claimed: Record<SeasonPassTrack, boolean>;
}

export interface SeasonPassStatus {
  season: SeasonCurrent;
  endsAt: string;
  currentLevel: number;
  xp: number;
  xpToNext: number;
  premium: boolean;
  tiers: SeasonPassTier[];
}

interface SeasonPassClaimResult {
  profile: PlayerProfile;
  status: SeasonPassStatus;
  granted: boolean;
  rewards: SeasonPassReward;
  message: string;
}

/** 서버가 정한 시즌이 없으면 달마다 새 시즌이 저절로 열린다. */
function monthlySeason(): SeasonCurrent {
  const [year, month] = getTodayKey().split("-").map(Number);
  const first = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01T00:00:00+09:00`;
  return {
    id: `month-${year}-${month}`,
    title: `${month}월 시즌`,
    theme: "MONTHLY",
    startsAt: first(year, month),
    endsAt: month === 12 ? first(year + 1, 1) : first(year, month + 1),
  };
}

const passTiers: Array<Omit<SeasonPassTier, "unlocked" | "claimed">> = [
  {
    level: 1,
    free: { label: "별 10", stars: 10 },
    premium: { label: "코인 50", coins: 50 },
  },
  {
    level: 2,
    free: { label: "힌트 x1", inventory: { hint: 1 } },
    premium: { label: "하트 3", hearts: 3 },
  },
  {
    level: 3,
    free: { label: "별 20", stars: 20 },
    premium: { label: "코인 120", coins: 120 },
  },
  {
    level: 4,
    free: { label: "해머 x1", inventory: { hammer: 1 } },
    premium: { label: "봄코트", cosmetic: "spring-coat" },
  },
  {
    level: 5,
    free: { label: "별 30", stars: 30 },
    premium: { label: "코인 200", coins: 200 },
  },
  {
    level: 6,
    free: { label: "해머 x1", inventory: { hammer: 1 } },
    premium: { label: "판다미", character: "panda" },
  },
  {
    level: 7,
    free: { label: "별 50", stars: 50 },
    premium: { label: "코인 400", coins: 400 },
  },
  {
    level: 8,
    free: { label: "섞기 x1", inventory: { shuffle: 1 } },
    premium: { label: "황금 보드", cosmetic: "gold-board" },
  },
  { level: 9, free: { label: "별 40", stars: 40 } },
  { level: 10, free: { label: "별 100", stars: 100 } },
  { level: 11, free: { label: "힌트 x2", inventory: { hint: 2 } } },
  { level: 12, free: { label: "별 50", stars: 50 } },
  { level: 13, free: { label: "3초 더 x1", inventory: { timePlus: 1 } } },
  { level: 14, free: { label: "별 50", stars: 50 } },
  { level: 15, free: { label: "별 150", stars: 150 } },
  { level: 16, free: { label: "해머 x2", inventory: { hammer: 2 } } },
  { level: 17, free: { label: "별 60", stars: 60 } },
  { level: 18, free: { label: "3초 더 x2", inventory: { timePlus: 2 } } },
  { level: 19, free: { label: "별 60", stars: 60 } },
  { level: 20, free: { label: "별 200", stars: 200 } },
  { level: 21, free: { label: "섞기 x2", inventory: { shuffle: 2 } } },
  { level: 22, free: { label: "별 70", stars: 70 } },
  { level: 23, free: { label: "3초 더 x2", inventory: { timePlus: 2 } } },
  { level: 24, free: { label: "별 70", stars: 70 } },
  { level: 25, free: { label: "별 250", stars: 250 } },
  { level: 26, free: { label: "힌트 x3", inventory: { hint: 3 } } },
  { level: 27, free: { label: "별 80", stars: 80 } },
  { level: 28, free: { label: "해머 x3", inventory: { hammer: 3 } } },
  { level: 29, free: { label: "별 80", stars: 80 } },
  { level: 30, free: { label: "금빛 천", cosmetic: "gold-board" } },
];

function passLevelFromXp(xp: number) {
  return Math.min(passTiers.length, Math.floor(Math.max(0, xp) / PASS_XP_PER_LEVEL) + 1);
}

interface PassRecord extends Record<SeasonPassTrack, number[]> {
  seasonId: string;
  /** 시즌이 열릴 때의 경험치. 여기서부터 모은 만큼만 이번 패스에 쌓인다 */
  startXp: number;
}

function readPass(profile: PlayerProfile): PassRecord | null {
  const raw = parseJson<Partial<PassRecord> | null>(
    localStorage.getItem(localKey(LOCAL_PASS_PREFIX, profile.uid)),
    null,
  );
  if (!raw || typeof raw.seasonId !== "string") return null;
  return {
    seasonId: raw.seasonId,
    startXp: Math.max(0, Number(raw.startXp) || 0),
    free: normalizePassClaimed(raw.free),
    premium: normalizePassClaimed(raw.premium),
  };
}

function writePass(profile: PlayerProfile, record: PassRecord) {
  localStorage.setItem(localKey(LOCAL_PASS_PREFIX, profile.uid), JSON.stringify(record));
}

/** 이번 시즌의 패스 기록. 처음 보는 시즌이면 지금 경험치에서 새로 시작한다. 저장은 하지 않는다. */
function passOf(profile: PlayerProfile, season: SeasonCurrent): PassRecord {
  const record = readPass(profile);
  if (record?.seasonId === season.id) return record;
  return { seasonId: season.id, startXp: profile.xp, free: [], premium: [] };
}

function normalizePassClaimed(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((level): level is number => Number.isInteger(level))
    .filter((level, index, list) => {
      return level >= 1 && level <= passTiers.length && list.indexOf(level) === index;
    })
    .sort((a, b) => a - b);
}

/** 이미 가진 천이 또 나오면 별로 바꿔 준다 */
function freeReward(profile: PlayerProfile, { free }: (typeof passTiers)[number], claimed = false) {
  return !claimed && free.cosmetic && profile.cosmetics.includes(free.cosmetic)
    ? { label: "별 300", stars: 300 }
    : free;
}

function buildSeasonPassStatus(
  profile: PlayerProfile,
  record: PassRecord,
  season: SeasonCurrent,
): SeasonPassStatus {
  const gained = Math.max(0, profile.xp - record.startXp);
  const currentLevel = passLevelFromXp(gained);
  const xp = currentLevel >= passTiers.length ? PASS_XP_PER_LEVEL : gained % PASS_XP_PER_LEVEL;
  return {
    season,
    endsAt: season.endsAt,
    currentLevel,
    xp,
    xpToNext: PASS_XP_PER_LEVEL,
    premium: profile.seasonPassPremium,
    tiers: passTiers.map((tier) => ({
      ...tier,
      free: freeReward(profile, tier, record.free.includes(tier.level)),
      unlocked: tier.level <= currentLevel,
      claimed: {
        free: record.free.includes(tier.level),
        premium: record.premium.includes(tier.level),
      },
    })),
  };
}

function applyPassReward(profile: PlayerProfile, reward: SeasonPassReward): PlayerProfile {
  const inventory = { ...profile.inventory };
  for (const [key, value] of Object.entries(reward.inventory || {})) {
    const inventoryKey = key as keyof PlayerProfile["inventory"];
    inventory[inventoryKey] = Math.min(
      999,
      (inventory[inventoryKey] || 0) + Math.max(0, Math.round(Number(value) || 0)),
    );
  }

  return {
    ...profile,
    hearts: Math.min(MAX_HEARTS, profile.hearts + Math.max(0, Math.round(reward.hearts || 0))),
    stars: profile.stars + Math.max(0, Math.round(reward.stars || 0)),
    coins: Math.min(9999999, profile.coins + Math.max(0, Math.round(reward.coins || 0))),
    inventory,
    unlockedCharacters:
      reward.character && !profile.unlockedCharacters.includes(reward.character)
        ? [...profile.unlockedCharacters, reward.character]
        : profile.unlockedCharacters,
    characterLevels:
      reward.character && !profile.characterLevels[reward.character]
        ? { ...profile.characterLevels, [reward.character]: 1 }
        : profile.characterLevels,
    cosmetics:
      reward.cosmetic && !profile.cosmetics.includes(reward.cosmetic)
        ? [...profile.cosmetics, reward.cosmetic]
        : profile.cosmetics,
  };
}

/** 시즌이 끝날 때까지 남은 날. 마지막 날은 1이다. */
export const seasonDaysLeft = (endsAt: string) =>
  Math.max(0, Math.ceil((Date.parse(endsAt) - Date.now()) / 86_400_000));

async function getSeasonCurrent(): Promise<SeasonCurrent> {
  const fallbackSeason = monthlySeason();
  try {
    const config = await getLiveOpsConfigCached();
    if (config?.season) return { ...fallbackSeason, ...config.season };
    const api = await getFirebaseLiveOpsApi();
    if (!api) return fallbackSeason;
    const { db, doc, getDoc } = api;
    const snapshot = await getDoc(doc(db, "liveConfig", "seasonCurrent"));
    return snapshot.exists() ? { ...fallbackSeason, ...snapshot.data() } : fallbackSeason;
  } catch {
    markServerDown();
    return fallbackSeason;
  }
}

/**
 * 시즌이 바뀌었으면 새 기록을 열고, 지난 시즌에 안 받은 무료 보상을 넣어 준다.
 * 새 기록은 여기서만 만든다. 다른 곳에서 먼저 만들면 안 받은 보상을 알 수 없게 된다.
 * 받을 것이 없으면 null.
 */
export async function settleLastSeason(profile: PlayerProfile): Promise<PlayerProfile | null> {
  const season = await getSeasonCurrent();
  const last = readPass(profile);
  if (last?.seasonId === season.id) return null;
  writePass(profile, passOf(profile, season));
  if (isOnline(profile) || (!last && !profile.xp)) return null;

  const monthly = last?.seasonId.startsWith("month-");
  const reached = monthly
    ? passLevelFromXp(profile.xp - last!.startXp)
    : Math.min(OLD_PASS.levels, Math.floor(profile.xp / OLD_PASS.xpPerLevel) + 1);
  const left = passTiers.filter(({ level }) => level <= reached && !last?.free.includes(level));
  if (!left.length) return null;
  const next = left.reduce((now, tier) => applyPassReward(now, freeReward(now, tier)), profile);
  await persistPlayerProfile(next);
  return next;
}

export async function getSeasonPassStatus(profile: PlayerProfile): Promise<SeasonPassStatus> {
  const season = await getSeasonCurrent();
  const fallback = buildSeasonPassStatus(profile, passOf(profile, season), season);

  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<Record<string, never>, SeasonPassStatus>(
      "getSeasonPassStatus",
      {},
    );
    return result || fallback;
  } catch {
    markServerDown();
    return fallback;
  }
}

export async function claimSeasonPassReward(
  profile: PlayerProfile,
  input: { level: number; track: SeasonPassTrack },
): Promise<SeasonPassClaimResult> {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<
      { level: number; track: SeasonPassTrack },
      SeasonPassClaimResult
    >("claimSeasonPassReward", input);
    if (result) return result;
  }

  const season = await getSeasonCurrent();
  // 화면을 켜 둔 채 달이 바뀌었으면 누른 보상도 지난 시즌 것이다
  const settled = await settleLastSeason(profile);
  if (settled) {
    return {
      profile: settled,
      status: buildSeasonPassStatus(settled, passOf(settled, season), season),
      granted: false,
      rewards: { label: "" },
      message: "새 시즌이 열렸어요. 지난 시즌 보상은 모두 넣어 뒀어요.",
    };
  }
  const record = passOf(profile, season);
  const status = buildSeasonPassStatus(profile, record, season);
  const tier = passTiers.find((item) => item.level === input.level);
  const reward = tier && (input.track === "free" ? freeReward(profile, tier) : tier.premium);
  if (!tier || !reward || input.level > status.currentLevel) {
    return {
      profile,
      status,
      granted: false,
      rewards: { label: "잠김" },
      message: "아직 열리지 않은 패스 보상이에요.",
    };
  }
  if (input.track === "premium" && !profile.seasonPassPremium) {
    return {
      profile,
      status,
      granted: false,
      rewards: reward,
      message: "프리미엄 패스가 필요해요.",
    };
  }
  if (record[input.track].includes(tier.level)) {
    return {
      profile,
      status,
      granted: false,
      rewards: reward,
      message: "이미 받은 패스 보상이에요.",
    };
  }

  const nextRecord = {
    ...record,
    [input.track]: [...record[input.track], tier.level].sort((a, b) => a - b),
  };
  const nextProfile = applyPassReward(profile, reward);
  const nextStatus = buildSeasonPassStatus(nextProfile, nextRecord, season);
  writePass(profile, nextRecord);
  await persistPlayerProfile(nextProfile);

  return {
    profile: nextProfile,
    status: nextStatus,
    granted: true,
    rewards: reward,
    message: `${reward.label} 수령 완료`,
  };
}
