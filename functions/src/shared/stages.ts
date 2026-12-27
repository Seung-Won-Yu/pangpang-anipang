/** 월드 스테이지 하나. 기계마다 규칙이 조금씩 다르다. */
interface Stage {
  /** 별 하나를 받는 점수 */
  goal: number;
  /** 이 기계의 특징. 월드와 판이 열릴 때 보여 준다 */
  note: string;
  /** 처음부터 놓여 있는 특수 블록 */
  gifts?: readonly ("smile" | "claw" | "rainbow")[];
  /** 나오는 동물 수. 적을수록 연쇄가 잦다 */
  kinds?: number;
  /** 도움 수치에 곱하는 값 */
  boost?: Partial<
    Record<
      "comboSpan" | "clawCharge" | "feverMs" | "feverCharge" | "coinValue" | "coinLuck",
      number
    >
  >;
}

/**
 * 목표 점수는 자동으로 돌린 판으로 맞췄다. 아무 데나 미는 판과 길게 이을 곳을 고르는 판을 반씩 섞었다.
 * 동물이 다섯 종류인 뒤쪽 기계는 목표가 이미 높아서 별 둘과 셋을 더 가깝게 둔다.
 */
const STAGES: readonly Stage[] = [
  { goal: 10_000, note: "가장 기본 기계예요" },
  { goal: 20_000, note: "웃는 인형 셋으로 시작해요", gifts: ["smile", "smile", "smile"] },
  { goal: 30_000, note: "집게가 두 배 빨리 차요", boost: { clawCharge: 2 } },
  { goal: 35_000, note: "캡슐 하나로 시작해요", gifts: ["rainbow"] },
  { goal: 30_000, note: "콤보를 서둘러 이어야 해요", boost: { comboSpan: 0.8 } },
  { goal: 65_000, note: "코인이 자주 나오고 다섯 배예요", boost: { coinValue: 5, coinLuck: 2 } },
  { goal: 90_000, note: "피버가 두 배 빨리 차요", boost: { feverCharge: 2 } },
  { goal: 110_000, note: "집게 셋으로 시작해요", gifts: ["claw", "claw", "claw"] },
  { goal: 150_000, note: "피버가 두 배 오래가요", boost: { feverMs: 2 } },
  { goal: 260_000, note: "동물이 다섯 종류만 나와요", kinds: 5 },
  {
    goal: 260_000,
    note: "다섯 종류지만 콤보는 서둘러야 해요",
    kinds: 5,
    boost: { comboSpan: 0.8 },
  },
  {
    goal: 450_000,
    note: "다섯 종류에 캡슐과 집게까지 있어요",
    kinds: 5,
    gifts: ["rainbow", "claw"],
  },
];
export const STAGE_COUNT = STAGES.length;
export const stageOf = (stage: number) => STAGES[stage - 1];

/** 별 1·2·3개를 받는 점수. */
export function stageGoals(stage: number) {
  const { goal, kinds } = stageOf(stage);
  return (kinds ? [1, 1.5, 2.2] : [1, 2, 4]).map((rate) => Math.round((goal * rate) / 1000) * 1000);
}

export const stageStars = (stage: number, score: number) =>
  stageGoals(stage).filter((goal) => score >= goal).length;

/** 스테이지 별 하나에 주는 별(재화). */
export const STAGE_STAR_REWARD = 25;

export interface StageProgress {
  chapter: string;
  /** 지금 도전할 스테이지. 끝까지 깨면 마지막보다 하나 크다 */
  currentStage: number;
  stars: Record<string, number>;
}

const inRange = (value: unknown, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number(value) || 0)));

export function stageProgress(raw?: Partial<StageProgress> | null): StageProgress {
  return {
    chapter: typeof raw?.chapter === "string" ? raw.chapter : "ch1",
    currentStage: inRange(raw?.currentStage, 1, STAGE_COUNT + 1),
    stars: Object.fromEntries(
      Object.entries(raw?.stars ?? {})
        .filter(([stage]) => stageOf(Number(stage)))
        .map(([stage, stars]) => [stage, inRange(stars, 0, 3)]),
    ),
  };
}

/** 스테이지를 깬 기록을 남긴다. 처음 받은 별만큼만 별(재화)을 준다. */
export function clearedStage(progress: StageProgress, stage: number, stars: number) {
  const before = progress.stars[stage] || 0;
  const best = Math.max(before, inRange(stars, 0, 3));
  return {
    progress: {
      ...progress,
      currentStage:
        stars > 0 && stage >= progress.currentStage
          ? Math.min(STAGE_COUNT + 1, stage + 1)
          : progress.currentStage,
      stars: { ...progress.stars, [stage]: best },
    },
    rewardStars: (best - before) * STAGE_STAR_REWARD,
  };
}

/** 같은 스테이지에서 이만큼 이어서 놓치면 다음 판을 도와준다 */
const MISSES_FOR_HELP = 2;

export const stageMisses = (raw: Record<string, unknown> | null): Record<string, number> =>
  Object.fromEntries(
    Object.entries(raw ?? {})
      .filter(([stage]) => stageOf(Number(stage)))
      .map(([stage, count]) => [stage, inRange(count, 0, 99)]),
  );

export const needsStageHelp = (misses: Record<string, number>, stage: number) =>
  (misses[stage] || 0) >= MISSES_FOR_HELP;

/** 통과하면 다시 0부터 센다. */
export const addStageTry = (
  misses: Record<string, number>,
  stage: number,
  passed: boolean,
): Record<string, number> => ({ ...misses, [stage]: passed ? 0 : (misses[stage] || 0) + 1 });
