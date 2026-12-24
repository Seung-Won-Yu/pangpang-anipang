/** 한 판에서 넘어야 할 점수: 월드 스테이지의 별, 대전 상대, 내 최고 기록. */
import { ANIMALS, type RandomSource, type Special } from "./engine";
import { GAME_SECONDS, type RunPerk } from "./rules";

/** 월드 스테이지 하나. 기계마다 규칙이 조금씩 다르다. */
interface Stage {
  /** 별 하나를 받는 점수 */
  goal: number;
  /** 이 기계의 특징. 월드와 판이 열릴 때 보여 준다 */
  note: string;
  /** 처음부터 놓여 있는 특수 블록 */
  gifts?: readonly Special[];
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

/** 스테이지 기계의 특징을 판을 여는 설정으로 바꾼다. 여러 번 놓친 판은 캡슐 하나를 더 넣어 준다. */
export function stageSetup(stage: number | null, perk: RunPerk, help = false) {
  if (!stage) return { perk };
  const { boost = {}, gifts = [], kinds } = stageOf(stage);
  const mixed = { ...perk };
  for (const [key, rate] of Object.entries(boost) as [keyof typeof boost, number][])
    mixed[key] = perk[key] * rate;
  // 피버가 빨리 차는 동물과 겹치면 쉴 새 없이 켜지므로 큰 쪽만 쓴다
  if (boost.feverCharge) mixed.feverCharge = Math.max(perk.feverCharge, boost.feverCharge);
  return {
    perk: mixed,
    gifts: help ? [...gifts, "rainbow" as const] : gifts,
    animals: kinds ? ANIMALS.slice(0, kinds) : undefined,
  };
}

/** 별 1·2·3개를 받는 점수. */
export function stageGoals(stage: number) {
  const { goal, kinds } = stageOf(stage);
  return (kinds ? [1, 1.5, 2.2] : [1, 2, 4]).map((rate) => Math.round((goal * rate) / 1000) * 1000);
}

export function stageStars(stage: number, score: number) {
  return stageGoals(stage).filter((goal) => score >= goal).length;
}

/** 판 도중에 점수가 넘으면 한 번 알리는 자리. */
export interface Mark {
  at: number;
  text: string;
}

export function runMarks(best: number, stage: number | null, target: number | null): Mark[] {
  const marks: Mark[] = [];
  if (stage)
    stageGoals(stage).forEach((at, i) => marks.push({ at, text: i ? `별 ${i + 1}개!` : "통과!" }));
  if (target) marks.push({ at: target, text: "승리 확정!" });
  if (best > 0 && !stage) marks.push({ at: best + 1, text: "신기록!" });
  return marks.sort((a, b) => a.at - b.at);
}

/** 10초마다 점수가 쌓인 비율. 콤보와 피버가 붙는 가운데가 가장 가파르다. */
const FLOW = [0, 0.09, 0.25, 0.46, 0.66, 0.83, 1];

/** 대전 상대가 마지막 점수까지 가는 1초마다의 점수. 사람처럼 몰아치기도 하고 쉬기도 한다. */
export function rivalPace(target: number, random: RandomSource) {
  const pace = [0];
  for (let part = 1; part < FLOW.length; part++) {
    const steps = Array.from({ length: 10 }, () => 0.3 + random() * 1.4);
    const total = steps.reduce((sum, step) => sum + step, 0);
    let score = target * FLOW[part - 1];
    for (const step of steps) {
      score += (target * (FLOW[part] - FLOW[part - 1]) * step) / total;
      pace.push(Math.round(score));
    }
  }
  // 시간을 더 얻은 판에서도 마지막 점수와 비교한다
  while (pace.length <= GAME_SECONDS + 30) pace.push(target);
  return pace;
}
