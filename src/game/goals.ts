/** 한 판에서 넘어야 할 점수: 월드 스테이지의 별, 대전 상대, 내 최고 기록. */
import { type RandomSource } from "./engine";
import { GAME_SECONDS } from "./rules";

/**
 * 스테이지마다 별 하나를 받는 점수. 자동으로 돌린 판으로 맞췄다.
 * 3.5초에 한 번 밀면 4스테이지, 2.5초면 8스테이지, 1.7초면 12스테이지에서 절반쯤 통과한다.
 */
const STAGE_GOALS = [
  10_000, 20_000, 35_000, 50_000, 70_000, 90_000, 115_000, 140_000, 170_000, 200_000, 240_000,
  300_000,
];
export const STAGE_COUNT = STAGE_GOALS.length;

/** 별 1·2·3개를 받는 점수. */
export function stageGoals(stage: number) {
  const goal = STAGE_GOALS[stage - 1];
  return [1, 1.5, 2.2].map((rate) => Math.round((goal * rate) / 1000) * 1000);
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
  if (best > 0) marks.push({ at: best + 1, text: "신기록!" });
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
