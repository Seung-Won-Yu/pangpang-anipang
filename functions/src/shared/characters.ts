import { type CharacterId, openCharacter, type PlayerProfile } from "./player.js";

/** 레벨 효과가 커지는 마지막 레벨. 예전에 더 올려 둔 레벨은 숫자를 그대로 두고 이 레벨의 효과를 준다. */
export const MAX_CHARACTER_LEVEL = 5;
/** 다음 레벨로 올리는 데 드는 별 */
const LEVEL_COSTS = [80, 200, 400, 800];
export const levelCost = (level: number) => LEVEL_COSTS[Math.max(1, level) - 1] ?? 0;

type Metric = "maxCombo" | "totalSpecials" | "totalMatches" | "totalPlays" | "level";

interface Character {
  animal: CharacterId;
  name: string;
  role: string;
  rarity: "COMMON" | "RARE" | "EPIC";
  skill: string;
  skillId: string;
  /**
   * 만나는 조건. 모두 프로필에 이미 쌓이는 기록이라 예전 기록도 그대로 인정된다.
   * 하루 일곱 판이면 나비는 첫날, 판다는 사나흘째에 만나는 정도로 잡았다.
   */
  unlock?: { metric: Metric; goal: number; label: string };
}

const CHARACTERS: readonly Character[] = [
  {
    animal: "puppy",
    name: "몽이",
    role: "시간 보너스",
    rarity: "COMMON",
    skill: "가끔 시간이 3초 늘어나요.",
    skillId: "puppy.lucky_time_3s",
  },
  {
    animal: "cat",
    name: "나비",
    role: "콤보 스타터",
    rarity: "COMMON",
    skill: "시작 콤보가 2 올라가요.",
    skillId: "cat.combo_start_plus_1",
    unlock: { metric: "maxCombo", goal: 10, label: "한 판에서 10콤보를 이으면 만나요" },
  },
  {
    animal: "rabbit",
    name: "토리",
    role: "캡슐",
    rarity: "RARE",
    skill: "캡슐 생성 확률이 올라가요.",
    skillId: "rabbit.rainbow_plus_1",
    unlock: { metric: "totalSpecials", goal: 30, label: "특수 인형을 30번 쓰면 만나요" },
  },
  {
    animal: "bear",
    name: "브라운",
    role: "폭발 범위",
    rarity: "RARE",
    skill: "집게가 둘레 8칸까지 집어요.",
    skillId: "bear.bomb_radius_plus_1",
    unlock: { metric: "totalMatches", goal: 3000, label: "인형 3,000개를 뽑으면 만나요" },
  },
  {
    animal: "panda",
    name: "판다",
    role: "피버 지속",
    rarity: "EPIC",
    skill: "피버 시간이 1.5초 늘어나요.",
    skillId: "panda.fever_duration_plus_2s",
    unlock: { metric: "level", goal: 10, label: "내 레벨이 10이 되면 만나요" },
  },
  {
    animal: "chick",
    name: "삐약이",
    role: "피버 충전",
    rarity: "EPIC",
    skill: "피버가 1.35배 빨리 차요.",
    skillId: "chick.fever_charge_1_5x",
    unlock: { metric: "totalPlays", goal: 25, label: "25판을 하면 만나요" },
  },
];

export interface CharacterDexEntry extends Omit<Character, "unlock"> {
  unlocked: boolean;
  level: number;
  affinity: number;
  plays: number;
  /** 여는 조건과 지금까지의 기록. 처음부터 함께하는 동물에는 없다. */
  unlock?: { label: string; goal: number; value: number };
}

export const characterName = (animal: CharacterId) =>
  CHARACTERS.find((item) => item.animal === animal)?.name ?? "인형";

export const buildCharacterDex = (profile: PlayerProfile): CharacterDexEntry[] =>
  CHARACTERS.map(({ unlock, ...character }) => ({
    ...character,
    unlocked: profile.unlockedCharacters.includes(character.animal),
    level: profile.characterLevels[character.animal] || 0,
    affinity: profile.characterAffinity[character.animal] || 0,
    plays: profile.characterPlays[character.animal] || 0,
    unlock: unlock && { label: unlock.label, goal: unlock.goal, value: profile[unlock.metric] },
  }));

/** 조건을 새로 채운 동물을 도감에 연다. */
export function openReached(profile: PlayerProfile) {
  const opened = CHARACTERS.filter(
    ({ animal, unlock }) =>
      unlock &&
      !profile.unlockedCharacters.includes(animal) &&
      profile[unlock.metric] >= unlock.goal,
  ).map(({ animal }) => animal);
  return { profile: opened.reduce(openCharacter, profile), opened };
}

export function levelUp(profile: PlayerProfile, animal: CharacterId) {
  const level = profile.characterLevels[animal] || 1;
  if (!profile.unlockedCharacters.includes(animal) || level >= MAX_CHARACTER_LEVEL)
    return { profile, leveled: false, cost: 0 };
  const cost = levelCost(level);
  if (profile.stars < cost) return { profile, leveled: false, cost };
  return {
    profile: {
      ...profile,
      stars: profile.stars - cost,
      characterLevels: { ...profile.characterLevels, [animal]: level + 1 },
    },
    leveled: true,
    cost,
  };
}
