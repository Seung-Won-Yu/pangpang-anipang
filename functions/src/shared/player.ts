/** 플레이어 기록의 모양과, 화면과 서버가 똑같이 지켜야 하는 규칙. */

export const CHARACTER_IDS = ["puppy", "cat", "rabbit", "bear", "panda", "chick"] as const;
export const COSMETIC_IDS = ["spring-coat", "gold-board"] as const;
export const AUTH_PROVIDER_IDS = ["anonymous", "google.com", "apple.com", "oidc.kakao"] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];
export type CosmeticId = (typeof COSMETIC_IDS)[number];
export type AuthProviderId = (typeof AUTH_PROVIDER_IDS)[number];
export type PlayerTier = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM" | "DIAMOND";
type PerCharacter = Partial<Record<CharacterId, number>>;

export interface PlayerInventory {
  hint: number;
  hammer: number;
  shuffle: number;
  timePlus: number;
}

export interface PlayerProfile {
  uid: string;
  nickname: string;
  hearts: number;
  coins: number;
  bestScore: number;
  totalScore: number;
  lastHeartAt: number;
  inventory: PlayerInventory;
  level: number;
  xp: number;
  stars: number;
  streak: number;
  lastDailyKey: string;
  completedDailyKeys: string[];
  rp: number;
  tier: PlayerTier;
  mainCharacter: CharacterId;
  unlockedCharacters: CharacterId[];
  characterLevels: PerCharacter;
  characterAffinity: PerCharacter;
  characterPlays: PerCharacter;
  cosmetics: CosmeticId[];
  totalPlays: number;
  totalMatches: number;
  maxCombo: number;
  totalSpecials: number;
  authProvider: AuthProviderId;
  linkedProviders: AuthProviderId[];
  seasonPassPremium: boolean;
  vipUntil: number;
  /** 기록을 서버에 두는 계정인지, 이 기기에만 두는지 */
  authMode: "firebase" | "local";
}

export interface PlayerStats extends Pick<
  PlayerProfile,
  | "uid"
  | "nickname"
  | "tier"
  | "rp"
  | "mainCharacter"
  | "level"
  | "xp"
  | "stars"
  | "coins"
  | "hearts"
  | "bestScore"
  | "totalScore"
  | "totalPlays"
  | "totalMatches"
  | "maxCombo"
  | "totalSpecials"
  | "streak"
  | "authProvider"
  | "linkedProviders"
  | "vipUntil"
> {
  nextHeartAt: number | null;
  averageScore: number;
}

export const MAX_HEARTS = 5;
/**
 * 하트 하나가 차는 시간. 한 판이 준비와 결과까지 90초 안팎이라 하트 5개는 7분 남짓이면 다 쓴다.
 * 8분이면 다 쓴 직후 하나가 돌아와 한 번에 6판쯤 하고, 40분 뒤에는 다시 가득 찬다.
 */
const HEART_REGEN_MS = 8 * 60 * 1000;
/** 저장하는 시각(ms)의 상한. 2100년. */
const MAX_TIME_MS = 4102444800000;
export const MAX_ITEMS = 999;
const MAX_POINTS = 99_999_999;

export function clampInt(value: unknown, fallback = 0, min = 0, max = MAX_POINTS) {
  const next = Math.round(Number(value));
  if (!Number.isFinite(next)) return fallback;
  return Math.min(max, Math.max(min, next));
}

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (value: unknown): value is T =>
    list.includes(value as T);

export const isCharacterId = oneOf(CHARACTER_IDS);
export const isAuthProviderId = oneOf(AUTH_PROVIDER_IDS);
const isCosmeticId = oneOf(COSMETIC_IDS);
const isTier = oneOf<PlayerTier>(["BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND"]);

/** 아는 값만 겹치지 않게 남긴다 */
const known = <T>(value: unknown, is: (item: unknown) => item is T): T[] =>
  Array.isArray(value) ? [...new Set(value.filter(is))] : [];

const perCharacter = (value: unknown, max = 999_999) => {
  const source = (value ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    CHARACTER_IDS.map((id) => [id, clampInt(source[id], 0, 0, max)]),
  ) as PerCharacter;
};

export function sanitizeNickname(value: unknown) {
  const name =
    typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 12).trim() : "";
  return name || "게스트";
}

export function tierFromRp(rp: number): PlayerTier {
  if (rp >= 2600) return "DIAMOND";
  if (rp >= 2100) return "PLATINUM";
  if (rp >= 1600) return "GOLD";
  if (rp >= 1200) return "SILVER";
  return "BRONZE";
}

/** 저장된 기록을 읽는다. 빠졌거나 틀린 값은 처음 값으로 채우고, 그동안 찬 하트를 넣는다. */
export function normalizeProfile(
  uid: string,
  data: Partial<PlayerProfile>,
  nickname: string,
  authMode: PlayerProfile["authMode"],
  now = Date.now(),
): PlayerProfile {
  const inventory: Partial<PlayerInventory> = data.inventory ?? {};
  const unlocked = known(data.unlockedCharacters, isCharacterId);
  const linked = known(data.linkedProviders, isAuthProviderId);
  return recoverHearts(
    {
      uid,
      nickname: sanitizeNickname(data.nickname || nickname),
      hearts: clampInt(data.hearts, MAX_HEARTS, 0, MAX_HEARTS),
      coins: clampInt(data.coins, 0, 0, 9_999_999),
      bestScore: clampInt(data.bestScore, 0, 0, 9_999_999),
      totalScore: clampInt(data.totalScore, 0, 0, 999_999_999),
      // 시계를 뒤로 돌려도 하트를 하염없이 기다리지 않게 지금보다 늦은 시각은 받지 않는다
      lastHeartAt: clampInt(data.lastHeartAt, now, 0, now),
      inventory: {
        hint: clampInt(inventory.hint, 2, 0, MAX_ITEMS),
        hammer: clampInt(inventory.hammer, 0, 0, MAX_ITEMS),
        shuffle: clampInt(inventory.shuffle, 1, 0, MAX_ITEMS),
        timePlus: clampInt(inventory.timePlus, 1, 0, MAX_ITEMS),
      },
      level: clampInt(data.level, 1, 1, 999),
      xp: clampInt(data.xp),
      stars: clampInt(data.stars),
      streak: clampInt(data.streak, 0, 0, 9999),
      lastDailyKey: typeof data.lastDailyKey === "string" ? data.lastDailyKey.slice(0, 10) : "",
      completedDailyKeys: Array.isArray(data.completedDailyKeys)
        ? data.completedDailyKeys.filter((key) => typeof key === "string").slice(-31)
        : [],
      rp: clampInt(data.rp, 1000, 0, 999_999),
      tier: isTier(data.tier) ? data.tier : "BRONZE",
      mainCharacter: isCharacterId(data.mainCharacter) ? data.mainCharacter : "puppy",
      // 몽이는 처음부터 함께한다
      unlockedCharacters: unlocked.includes("puppy") ? unlocked : ["puppy", ...unlocked],
      characterLevels: perCharacter({ puppy: 1, ...data.characterLevels }, 99),
      characterAffinity: perCharacter(data.characterAffinity),
      characterPlays: perCharacter(data.characterPlays),
      cosmetics: known(data.cosmetics, isCosmeticId),
      totalPlays: clampInt(data.totalPlays),
      totalMatches: clampInt(data.totalMatches),
      maxCombo: clampInt(data.maxCombo, 0, 0, 999),
      totalSpecials: clampInt(data.totalSpecials),
      authProvider: isAuthProviderId(data.authProvider) ? data.authProvider : "anonymous",
      linkedProviders: linked.length ? linked : ["anonymous"],
      seasonPassPremium: data.seasonPassPremium === true,
      vipUntil: clampInt(data.vipUntil, 0, 0, MAX_TIME_MS),
      authMode,
    },
    now,
  );
}

export function recoverHearts(profile: PlayerProfile, now = Date.now()): PlayerProfile {
  if (profile.hearts >= MAX_HEARTS) return { ...profile, hearts: MAX_HEARTS, lastHeartAt: now };
  const gained = Math.floor(Math.max(0, now - profile.lastHeartAt) / HEART_REGEN_MS);
  if (gained <= 0) return profile;
  const hearts = Math.min(MAX_HEARTS, profile.hearts + gained);
  return {
    ...profile,
    hearts,
    lastHeartAt: hearts >= MAX_HEARTS ? now : profile.lastHeartAt + gained * HEART_REGEN_MS,
  };
}

/** 하트를 더하거나 뺀다. 가득 찬 때부터 다시 시간을 잰다. */
export function changeHearts(profile: PlayerProfile, by: number, now = Date.now()): PlayerProfile {
  const hearts = clampInt(profile.hearts + by, 0, 0, MAX_HEARTS);
  const full = hearts >= MAX_HEARTS || profile.hearts >= MAX_HEARTS;
  return { ...profile, hearts, lastHeartAt: full ? now : profile.lastHeartAt };
}

export const getNextHeartAt = (profile: PlayerProfile) =>
  profile.hearts >= MAX_HEARTS ? null : profile.lastHeartAt + HEART_REGEN_MS;

export function buildPlayerStats(saved: PlayerProfile): PlayerStats {
  const profile = recoverHearts(saved);
  return {
    uid: profile.uid,
    nickname: profile.nickname,
    tier: profile.tier,
    rp: profile.rp,
    mainCharacter: profile.mainCharacter,
    level: profile.level,
    xp: profile.xp,
    stars: profile.stars,
    coins: profile.coins,
    hearts: profile.hearts,
    nextHeartAt: getNextHeartAt(profile),
    bestScore: profile.bestScore,
    totalScore: profile.totalScore,
    totalPlays: profile.totalPlays,
    averageScore: profile.totalPlays ? Math.round(profile.totalScore / profile.totalPlays) : 0,
    totalMatches: profile.totalMatches,
    maxCombo: profile.maxCombo,
    totalSpecials: profile.totalSpecials,
    streak: profile.streak,
    authProvider: profile.authProvider,
    linkedProviders: profile.linkedProviders,
    vipUntil: profile.vipUntil,
  };
}

/** 한꺼번에 주는 보상. 패스, 결제 상품, 선물이 모두 이 모양을 쓴다. */
export interface Reward {
  stars?: number;
  coins?: number;
  hearts?: number;
  inventory?: Partial<PlayerInventory>;
  character?: CharacterId;
  cosmetic?: CosmeticId;
}

export function addItems(inventory: PlayerInventory, items: Partial<PlayerInventory> = {}) {
  const next = { ...inventory };
  for (const [key, count] of Object.entries(items) as [keyof PlayerInventory, number][])
    next[key] = clampInt(next[key] + count, next[key], 0, MAX_ITEMS);
  return next;
}

export function openCharacter(profile: PlayerProfile, animal: CharacterId): PlayerProfile {
  if (profile.unlockedCharacters.includes(animal)) return profile;
  return {
    ...profile,
    unlockedCharacters: [...profile.unlockedCharacters, animal],
    characterLevels: {
      ...profile.characterLevels,
      [animal]: profile.characterLevels[animal] || 1,
    },
  };
}

export function applyReward(profile: PlayerProfile, reward: Reward): PlayerProfile {
  const { stars = 0, coins = 0, hearts = 0, inventory, character, cosmetic } = reward;
  const next = character ? openCharacter(profile, character) : profile;
  return {
    ...(hearts ? changeHearts(next, hearts) : next),
    stars: clampInt(profile.stars + stars, profile.stars),
    coins: clampInt(profile.coins + coins, profile.coins, 0, 9_999_999),
    inventory: addItems(profile.inventory, inventory),
    cosmetics:
      cosmetic && !profile.cosmetics.includes(cosmetic)
        ? [...profile.cosmetics, cosmetic]
        : profile.cosmetics,
  };
}
