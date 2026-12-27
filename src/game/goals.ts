/** 한 판에서 넘어야 할 점수: 월드 스테이지의 별, 대전 상대, 내 최고 기록. */
import { stageGoals, stageOf } from "@shared/stages";
import { ANIMALS, type RandomSource } from "./engine";
import { GAME_SECONDS, type RunPerk } from "./rules";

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
