import { isOnline, useFirebaseFunctions } from "../firebaseConfig";
import {
  type CharacterId,
  MAX_CHARACTER_LEVEL,
  type PlayerProfile,
  persistPlayerProfile,
} from "../player";
import { callLiveOpsFunction, markServerDown } from "./server";

export interface CharacterDexEntry {
  animal: CharacterId;
  name: string;
  role: string;
  rarity: "COMMON" | "RARE" | "EPIC";
  skill: string;
  skillId: string;
  unlocked: boolean;
  level: number;
  affinity: number;
  plays: number;
  /** 여는 조건과 지금까지의 기록. 처음부터 함께하는 동물에는 없다. */
  unlock?: { label: string; goal: number; value: number };
}

const characterDex = [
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
  },
  {
    animal: "rabbit",
    name: "토리",
    role: "캡슐",
    rarity: "RARE",
    skill: "캡슐 생성 확률이 올라가요.",
    skillId: "rabbit.rainbow_plus_1",
  },
  {
    animal: "bear",
    name: "브라운",
    role: "폭발 범위",
    rarity: "RARE",
    skill: "집게가 둘레 8칸까지 집어요.",
    skillId: "bear.bomb_radius_plus_1",
  },
  {
    animal: "panda",
    name: "판다",
    role: "피버 지속",
    rarity: "EPIC",
    skill: "피버 시간이 1.5초 늘어나요.",
    skillId: "panda.fever_duration_plus_2s",
  },
  {
    animal: "chick",
    name: "삐약이",
    role: "피버 충전",
    rarity: "EPIC",
    skill: "피버가 1.35배 빨리 차요.",
    skillId: "chick.fever_charge_1_5x",
  },
] satisfies Omit<CharacterDexEntry, "unlocked" | "level" | "affinity" | "plays" | "unlock">[];

/**
 * 동물을 만나는 조건. 모두 프로필에 이미 쌓이는 기록이라 예전 기록도 그대로 인정된다.
 * 하루 일곱 판이면 나비는 첫날, 판다는 사나흘째에 만나는 정도로 잡았다.
 */
export const characterName = (animal: CharacterId) =>
  characterDex.find((item) => item.animal === animal)?.name ?? "인형";

const characterUnlocks: Partial<
  Record<
    CharacterId,
    {
      metric: "maxCombo" | "totalSpecials" | "totalMatches" | "totalPlays" | "level";
      goal: number;
      label: string;
    }
  >
> = {
  cat: { metric: "maxCombo", goal: 10, label: "한 판에서 10콤보를 이으면 만나요" },
  rabbit: { metric: "totalSpecials", goal: 30, label: "특수 인형을 30번 쓰면 만나요" },
  bear: { metric: "totalMatches", goal: 3000, label: "인형 3,000개를 뽑으면 만나요" },
  chick: { metric: "totalPlays", goal: 25, label: "25판을 하면 만나요" },
  panda: { metric: "level", goal: 10, label: "내 레벨이 10이 되면 만나요" },
};

function buildLocalCharacterDex(profile: PlayerProfile): CharacterDexEntry[] {
  return characterDex.map((character) => {
    const rule = characterUnlocks[character.animal];
    return {
      ...character,
      unlocked: profile.unlockedCharacters.includes(character.animal),
      level: profile.characterLevels[character.animal] || 0,
      affinity: profile.characterAffinity[character.animal] || 0,
      plays: profile.characterPlays[character.animal] || 0,
      unlock: rule && { label: rule.label, goal: rule.goal, value: profile[rule.metric] },
    };
  });
}

/** 조건을 채운 동물을 도감에 연다. 서버 함수를 쓰는 계정은 서버가 정한다. */
export async function openCharacters(profile: PlayerProfile) {
  const opened = characterDex.filter(({ animal }) => {
    const rule = characterUnlocks[animal];
    return (
      rule && !profile.unlockedCharacters.includes(animal) && profile[rule.metric] >= rule.goal
    );
  });
  if (!opened.length || (isOnline(profile) && useFirebaseFunctions)) return { profile, opened: [] };

  const characterLevels = { ...profile.characterLevels };
  for (const { animal } of opened) characterLevels[animal] = characterLevels[animal] || 1;
  const nextProfile = {
    ...profile,
    unlockedCharacters: [...profile.unlockedCharacters, ...opened.map(({ animal }) => animal)],
    characterLevels,
  };
  await persistPlayerProfile(nextProfile);
  return { profile: nextProfile, opened: opened.map(({ animal }) => animal) };
}

export async function getCharacterDex(profile: PlayerProfile): Promise<CharacterDexEntry[]> {
  const fallback = buildLocalCharacterDex(profile);
  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<
      Record<string, never>,
      { characters: CharacterDexEntry[] }
    >("getCharacterDex", {});
    return Array.isArray(result?.characters) ? result.characters : fallback;
  } catch {
    markServerDown();
    return fallback;
  }
}

export async function setMainCharacter(profile: PlayerProfile, animal: CharacterId) {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<{ animal: CharacterId }, { profile: PlayerProfile }>(
      "setMainCharacter",
      { animal },
    );
    if (result) return result.profile;
  }

  if (!profile.unlockedCharacters.includes(animal)) return profile;
  const nextProfile = { ...profile, mainCharacter: animal };
  await persistPlayerProfile(nextProfile);
  return nextProfile;
}

/** 다음 레벨로 올리는 데 드는 별 */
const LEVEL_COSTS = [80, 200, 400, 800];
export const levelCost = (level: number) => LEVEL_COSTS[Math.max(1, level) - 1] ?? 0;

export async function levelUpCharacter(profile: PlayerProfile, animal: CharacterId) {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<
      { animal: CharacterId },
      { profile: PlayerProfile; leveled: boolean; cost: number }
    >("levelUpCharacter", { animal });
    if (result) return result;
  }

  if (!profile.unlockedCharacters.includes(animal)) {
    return { profile, leveled: false, cost: 0 };
  }
  const currentLevel = profile.characterLevels[animal] || 1;
  if (currentLevel >= MAX_CHARACTER_LEVEL) return { profile, leveled: false, cost: 0 };
  const cost = levelCost(currentLevel);
  if (profile.stars < cost) return { profile, leveled: false, cost };
  const nextProfile = {
    ...profile,
    stars: profile.stars - cost,
    characterLevels: {
      ...profile.characterLevels,
      [animal]: currentLevel + 1,
    },
  };
  await persistPlayerProfile(nextProfile);
  return { profile: nextProfile, leveled: true, cost };
}
