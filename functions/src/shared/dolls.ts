import { dayNumber } from "./calendar.js";
import { CHARACTER_IDS, type CharacterId, type PlayerProfile } from "./player.js";

/** 판에서 뽑은 인형을 동물마다 모은다. */
export type PerDoll = Record<CharacterId, number>;
/** 판에 까는 천. plain은 처음부터 있는 천이고, 동물 이름은 그 동물을 모아 얻는다 */
export type ClothId = "plain" | CharacterId | "gold";

export interface DollStep {
  goal: number;
  stars?: number;
  /** 그 동물 색의 판 천 */
  cloth?: boolean;
  /** 그 동물이 입는 옷 */
  outfit?: boolean;
}

const STEPS: readonly DollStep[] = [
  { goal: 100, stars: 50 },
  { goal: 500, cloth: true },
  { goal: 2000, outfit: true },
  { goal: 6000, stars: 500 },
];
/** 네 단계를 다 받은 뒤에는 2,000개마다 별을 준다 */
export const dollStep = (step: number): DollStep =>
  STEPS[step] ?? { goal: 6000 + (step - STEPS.length + 1) * 2000, stars: 150 };

export interface DollShelf {
  counts: PerDoll;
  /** 동물마다 받은 보상 수 */
  claimed: PerDoll;
  cloth: ClothId;
  /** 옷을 입혀 둔 동물 */
  dressed: CharacterId[];
}

export const perDoll = (value: (animal: CharacterId) => unknown) =>
  Object.fromEntries(
    CHARACTER_IDS.map((animal) => [animal, Math.max(0, Math.floor(Number(value(animal)) || 0))]),
  ) as PerDoll;

export const sumDolls = (haul: PerDoll) =>
  CHARACTER_IDS.reduce((sum, animal) => sum + haul[animal], 0);

const has = (shelf: DollShelf, animal: CharacterId, kind: "cloth" | "outfit") =>
  shelf.claimed[animal] > STEPS.findIndex((step) => step[kind]);
export const hasOutfit = (shelf: DollShelf, animal: CharacterId) => has(shelf, animal, "outfit");

/** 가진 판 천. 금빛 천은 시즌 패스에서 얻는다. */
export function ownedCloths(
  shelf: DollShelf,
  { cosmetics }: Pick<PlayerProfile, "cosmetics">,
): ClothId[] {
  return [
    "plain",
    ...CHARACTER_IDS.filter((animal) => has(shelf, animal, "cloth")),
    ...(cosmetics.includes("gold-board") ? (["gold"] as const) : []),
  ];
}

/** 저장된 진열장을 읽는다. 얻지 않은 천과 옷은 뺀다. */
export function dollShelf(raw: Partial<DollShelf> | null, profile: PlayerProfile): DollShelf {
  const shelf: DollShelf = {
    // 모으기가 생기기 전에 뽑은 인형은 동물별 기록이 없어 고르게 나눠 넣는다
    counts: perDoll((animal) =>
      raw ? raw.counts?.[animal] : profile.totalMatches / CHARACTER_IDS.length,
    ),
    claimed: perDoll((animal) => raw?.claimed?.[animal]),
    cloth: "plain",
    dressed: [],
  };
  const dressed: unknown = raw?.dressed;
  if (Array.isArray(dressed))
    shelf.dressed = CHARACTER_IDS.filter(
      (animal) => dressed.includes(animal) && hasOutfit(shelf, animal),
    );
  if (raw?.cloth && ownedCloths(shelf, profile).includes(raw.cloth)) shelf.cloth = raw.cloth;
  return shelf;
}

/**
 * 뽑은 인형 하나를 몇 개로 셀지. 오늘의 인형과 대표 인형은 두 배, 둘이 겹치면 세 배다.
 * 오늘의 인형은 날짜로 정해져 모두에게 같고, 대표는 직접 골라 먼저 모을 인형을 정할 수 있다.
 */
export const dollRate = (animal: CharacterId, main: CharacterId, today?: string) =>
  1 +
  Number(animal === CHARACTER_IDS[dayNumber(today) % CHARACTER_IDS.length]) +
  Number(animal === main);

export const canClaimDoll = (shelf: DollShelf, animal: CharacterId) =>
  shelf.counts[animal] >= dollStep(shelf.claimed[animal]).goal;

/** 한 판에서 뽑은 인형을 넣고, 새로 보상을 받을 수 있게 된 동물을 알려 준다. */
export function addHaul(shelf: DollShelf, haul: PerDoll, main: CharacterId, today: string) {
  const next = {
    ...shelf,
    counts: perDoll(
      (animal) => shelf.counts[animal] + haul[animal] * dollRate(animal, main, today),
    ),
  };
  const gathered = CHARACTER_IDS.filter(
    (animal) => !canClaimDoll(shelf, animal) && canClaimDoll(next, animal),
  );
  return { shelf: next, gathered };
}

/** 다음 보상을 받는다. 천은 바로 깔고 옷은 바로 입힌다. 아직이면 null. */
export function takeDollGift(shelf: DollShelf, animal: CharacterId) {
  if (!canClaimDoll(shelf, animal)) return null;
  const step = dollStep(shelf.claimed[animal]);
  const next: DollShelf = {
    ...shelf,
    claimed: { ...shelf.claimed, [animal]: shelf.claimed[animal] + 1 },
    cloth: step.cloth ? animal : shelf.cloth,
    dressed: step.outfit ? [...shelf.dressed, animal] : shelf.dressed,
  };
  return { step, shelf: next };
}

export function toggleOutfit(shelf: DollShelf, animal: CharacterId): DollShelf {
  if (!hasOutfit(shelf, animal)) return shelf;
  const dressed = shelf.dressed.includes(animal)
    ? shelf.dressed.filter((item) => item !== animal)
    : [...shelf.dressed, animal];
  return { ...shelf, dressed };
}
