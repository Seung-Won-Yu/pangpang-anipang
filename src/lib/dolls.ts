import { dayNumber } from "./calendar";
import { persistPlayerProfile, type CharacterId, type PlayerProfile } from "./player";

/**
 * 판에서 뽑은 인형을 동물마다 모은다. 개수와 고른 천·옷은 이 기기에만 남는다.
 * 온라인을 켤 때는 별 보상을 서버에서 주도록 옮겨야 한다.
 */
const LOCAL_DOLLS_PREFIX = "ani-pang-dolls";
const DOLLS: readonly CharacterId[] = ["puppy", "cat", "rabbit", "bear", "panda", "chick"];

type PerDoll = Record<CharacterId, number>;
/** 판에 까는 천. plain은 처음부터 있는 천이고, 동물 이름은 그 동물을 모아 얻는다 */
export type ClothId = "plain" | CharacterId | "gold";

interface DollStep {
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

const perDoll = (value: (animal: CharacterId) => number) =>
  Object.fromEntries(
    DOLLS.map((animal) => [animal, Math.max(0, Math.floor(value(animal) || 0))]),
  ) as PerDoll;

const has = (shelf: DollShelf, animal: CharacterId, kind: "cloth" | "outfit") =>
  shelf.claimed[animal] > STEPS.findIndex((step) => step[kind]);
export const hasOutfit = (shelf: DollShelf, animal: CharacterId) => has(shelf, animal, "outfit");

/** 가진 판 천. 금빛 천은 시즌 패스에서 얻는다. */
export function ownedCloths(shelf: DollShelf, profile: PlayerProfile): ClothId[] {
  return [
    "plain",
    ...DOLLS.filter((animal) => has(shelf, animal, "cloth")),
    ...(profile.cosmetics.includes("gold-board") ? (["gold"] as const) : []),
  ];
}

const keyOf = (profile: PlayerProfile) => `${LOCAL_DOLLS_PREFIX}:${profile.uid}`;

function write(profile: PlayerProfile, shelf: DollShelf) {
  localStorage.setItem(keyOf(profile), JSON.stringify(shelf));
  return shelf;
}

export function readDolls(profile: PlayerProfile): DollShelf {
  let raw: Partial<DollShelf> | null = null;
  try {
    raw = JSON.parse(localStorage.getItem(keyOf(profile)) ?? "null") as Partial<DollShelf> | null;
  } catch {
    // 읽지 못하면 처음부터 다시 만든다
  }
  if (!raw)
    // 모으기가 생기기 전에 뽑은 인형은 동물별 기록이 없어 고르게 나눠 넣는다
    return write(profile, {
      counts: perDoll(() => profile.totalMatches / DOLLS.length),
      claimed: perDoll(() => 0),
      cloth: "plain",
      dressed: [],
    });

  const shelf: DollShelf = {
    counts: perDoll((animal) => Number(raw.counts?.[animal])),
    claimed: perDoll((animal) => Number(raw.claimed?.[animal])),
    cloth: "plain",
    dressed: [],
  };
  shelf.dressed = DOLLS.filter(
    (animal) => raw.dressed?.includes?.(animal) && hasOutfit(shelf, animal),
  );
  if (raw.cloth && ownedCloths(shelf, profile).includes(raw.cloth)) shelf.cloth = raw.cloth;
  return shelf;
}

/**
 * 뽑은 인형 하나를 몇 개로 셀지. 오늘의 인형과 대표 인형은 두 배, 둘이 겹치면 세 배다.
 * 오늘의 인형은 날짜로 정해져 모두에게 같고, 대표는 직접 골라 먼저 모을 인형을 정할 수 있다.
 */
export const dollRate = (animal: CharacterId, main: CharacterId) =>
  1 + Number(animal === DOLLS[dayNumber() % DOLLS.length]) + Number(animal === main);

/** 한 판에서 뽑은 인형을 넣고, 새로 보상을 받을 수 있게 된 동물을 알려 준다. */
export function addDolls(profile: PlayerProfile, haul: PerDoll): CharacterId[] {
  const shelf = readDolls(profile);
  const counts = perDoll(
    (animal) => shelf.counts[animal] + haul[animal] * dollRate(animal, profile.mainCharacter),
  );
  write(profile, { ...shelf, counts });
  return DOLLS.filter((animal) => {
    const { goal } = dollStep(shelf.claimed[animal]);
    return shelf.counts[animal] < goal && counts[animal] >= goal;
  });
}

export const canClaimDoll = (shelf: DollShelf, animal: CharacterId) =>
  shelf.counts[animal] >= dollStep(shelf.claimed[animal]).goal;

/** 다음 보상을 받는다. 천은 바로 깔고 옷은 바로 입힌다. 아직이면 null. */
export async function claimDoll(profile: PlayerProfile, animal: CharacterId) {
  const shelf = readDolls(profile);
  if (!canClaimDoll(shelf, animal)) return null;
  const step = dollStep(shelf.claimed[animal]);
  const next = write(profile, {
    ...shelf,
    claimed: { ...shelf.claimed, [animal]: shelf.claimed[animal] + 1 },
    cloth: step.cloth ? animal : shelf.cloth,
    dressed: step.outfit ? [...shelf.dressed, animal] : shelf.dressed,
  });
  if (!step.stars) return { step, shelf: next, profile };
  const paid = { ...profile, stars: profile.stars + step.stars };
  await persistPlayerProfile(paid);
  return { step, shelf: next, profile: paid };
}

export const chooseCloth = (profile: PlayerProfile, cloth: ClothId) =>
  write(profile, { ...readDolls(profile), cloth });

export function toggleOutfit(profile: PlayerProfile, animal: CharacterId) {
  const shelf = readDolls(profile);
  const dressed = shelf.dressed.includes(animal)
    ? shelf.dressed.filter((item) => item !== animal)
    : [...shelf.dressed, animal];
  return write(profile, { ...shelf, dressed });
}
