import { getTodayKey } from "./calendar.js";
import { applyReward, clampInt, type PlayerProfile, type Reward } from "./player.js";

/** 하루 일곱 판이면 보통 빠르기로 한 달에 거의 다 연다 */
const PASS_XP_PER_LEVEL = 2400;
/** 달마다 시즌이 바뀌기 전에 쓰던 패스. 그때 못 받은 보상을 셈할 때만 쓴다 */
const OLD_PASS = { levels: 8, xpPerLevel: 500 };

export interface Season {
  id: string;
  title: string;
  endsAt: string;
}

export type SeasonPassTrack = "free" | "premium";
export type SeasonPassReward = Reward & { label: string };

interface PassTier {
  level: number;
  free: SeasonPassReward;
  /** 결제가 열린 곳에서만 보인다 */
  premium?: SeasonPassReward;
}

export interface SeasonPassTier extends PassTier {
  unlocked: boolean;
  claimed: Record<SeasonPassTrack, boolean>;
}

export interface SeasonPassStatus {
  season: Season;
  currentLevel: number;
  xp: number;
  xpToNext: number;
  premium: boolean;
  tiers: SeasonPassTier[];
}

export interface PassRecord extends Record<SeasonPassTrack, number[]> {
  seasonId: string;
  /** 시즌이 열릴 때의 경험치. 여기서부터 모은 만큼만 이번 패스에 쌓인다 */
  startXp: number;
}

/** 달마다 새 시즌이 저절로 열린다. */
export function currentSeason(today = getTodayKey()): Season {
  const [year, month] = today.split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    id: `month-${year}-${month}`,
    title: `${month}월 시즌`,
    endsAt: `${next}-01T00:00:00+09:00`,
  };
}

/** 시즌이 끝날 때까지 남은 날. 마지막 날은 1이다. */
export const seasonDaysLeft = (endsAt: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 86_400_000));

const stars = (count: number): SeasonPassReward => ({ label: `별 ${count}`, stars: count });
const coins = (count: number): SeasonPassReward => ({ label: `코인 ${count}`, coins: count });
const hint = (count: number) => ({ label: `힌트 x${count}`, inventory: { hint: count } });
const hammer = (count: number) => ({ label: `해머 x${count}`, inventory: { hammer: count } });
const shuffle = (count: number) => ({ label: `섞기 x${count}`, inventory: { shuffle: count } });
const time = (count: number) => ({ label: `3초 더 x${count}`, inventory: { timePlus: count } });

const FREE: readonly SeasonPassReward[] = [
  stars(10),
  hint(1),
  stars(20),
  hammer(1),
  stars(30),
  hammer(1),
  stars(50),
  shuffle(1),
  stars(40),
  stars(100),
  hint(2),
  stars(50),
  time(1),
  stars(50),
  stars(150),
  hammer(2),
  stars(60),
  time(2),
  stars(60),
  stars(200),
  shuffle(2),
  stars(70),
  time(2),
  stars(70),
  stars(250),
  hint(3),
  stars(80),
  hammer(3),
  stars(80),
  { label: "금빛 천", cosmetic: "gold-board" },
];
const PREMIUM: readonly SeasonPassReward[] = [
  coins(50),
  { label: "하트 3", hearts: 3 },
  coins(120),
  { label: "봄코트", cosmetic: "spring-coat" },
  coins(200),
  { label: "판다", character: "panda" },
  coins(400),
  { label: "황금 보드", cosmetic: "gold-board" },
];
const TIERS: readonly PassTier[] = FREE.map((free, i) => ({
  level: i + 1,
  free,
  premium: PREMIUM[i],
}));

const levelFrom = (xp: number) =>
  Math.min(TIERS.length, Math.floor(Math.max(0, xp) / PASS_XP_PER_LEVEL) + 1);

const claimedLevels = (value: unknown) => {
  const claimed = new Set(Array.isArray(value) ? value.map(Number) : []);
  return TIERS.map(({ level }) => level).filter((level) => claimed.has(level));
};

/** 저장된 패스 기록. 한 번도 연 적이 없으면 null. */
export function passRecord(raw: Partial<PassRecord> | null | undefined): PassRecord | null {
  if (!raw || typeof raw.seasonId !== "string") return null;
  return {
    seasonId: raw.seasonId,
    startXp: clampInt(raw.startXp),
    free: claimedLevels(raw.free),
    premium: claimedLevels(raw.premium),
  };
}

const freshPass = (profile: PlayerProfile, season: Season): PassRecord => ({
  seasonId: season.id,
  startXp: profile.xp,
  free: [],
  premium: [],
});

/** 이미 가진 천이 또 나오면 별로 바꿔 준다 */
const freeReward = (profile: PlayerProfile, { free }: PassTier, claimed = false) =>
  !claimed && free.cosmetic && profile.cosmetics.includes(free.cosmetic) ? stars(300) : free;

export function passStatus(
  profile: PlayerProfile,
  saved: PassRecord | null,
  season: Season,
): SeasonPassStatus {
  const record = saved?.seasonId === season.id ? saved : freshPass(profile, season);
  const gained = Math.max(0, profile.xp - record.startXp);
  const currentLevel = levelFrom(gained);
  return {
    season,
    currentLevel,
    xp: currentLevel >= TIERS.length ? PASS_XP_PER_LEVEL : gained % PASS_XP_PER_LEVEL,
    xpToNext: PASS_XP_PER_LEVEL,
    premium: profile.seasonPassPremium,
    tiers: TIERS.map((tier) => ({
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

/**
 * 시즌이 바뀌었으면 새 기록을 열고, 지난 시즌에 안 받은 보상을 넣어 준다.
 * 새 기록은 여기서만 만든다. 다른 곳에서 먼저 만들면 안 받은 보상을 알 수 없게 된다.
 */
export function openSeason(profile: PlayerProfile, last: PassRecord | null, season: Season) {
  if (last?.seasonId === season.id) return { profile, pass: last, paid: false };
  const pass = freshPass(profile, season);
  const { seasonPassPremium: premium } = profile;
  // 프리미엄 패스는 산 시즌에만 쓴다
  const base = premium ? { ...profile, seasonPassPremium: false } : profile;
  if (!last && !profile.xp) return { profile: base, pass, paid: false };

  const reached = last?.seasonId.startsWith("month-")
    ? levelFrom(profile.xp - last.startXp)
    : Math.min(OLD_PASS.levels, Math.floor(profile.xp / OLD_PASS.xpPerLevel) + 1);
  let next = base;
  for (const tier of TIERS.slice(0, reached)) {
    if (!last?.free.includes(tier.level)) next = applyReward(next, freeReward(next, tier));
    if (premium && last && tier.premium && !last.premium.includes(tier.level))
      next = applyReward(next, tier.premium);
  }
  return { profile: next, pass, paid: next !== base };
}

/** 열린 패스 보상을 받는다. */
export function claimPass(
  profile: PlayerProfile,
  record: PassRecord,
  season: Season,
  level: number,
  track: SeasonPassTrack,
): { profile: PlayerProfile; pass: PassRecord; reward: SeasonPassReward | null; message: string } {
  const status = passStatus(profile, record, season);
  const tier = status.tiers.find((item) => item.level === level);
  const reward = tier?.[track];
  const no = (message: string) => ({ profile, pass: record, reward: null, message });
  if (!tier?.unlocked || !reward) return no("아직 열리지 않은 패스 보상이에요.");
  if (track === "premium" && !profile.seasonPassPremium) return no("프리미엄 패스가 필요해요.");
  if (tier.claimed[track]) return no("이미 받은 패스 보상이에요.");
  return {
    profile: applyReward(profile, reward),
    pass: { ...record, [track]: [...record[track], level].sort((a, b) => a - b) },
    reward,
    message: "",
  };
}
