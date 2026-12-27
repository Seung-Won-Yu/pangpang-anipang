import { getTodayKey } from "./calendar.js";
import { openReached } from "./characters.js";
import { addHaul, sumDolls, type PerDoll } from "./dolls.js";
import { addWeeklyRun, pickDailyMission, STREAK_GIFT_DAYS } from "./missions.js";
import { applyReward, changeHearts, clampInt, type CharacterId } from "./player.js";
import { refresh, type Player } from "./records.js";
import { addRun, completeDaily, levelFromXp, runReward, type RunRecord } from "./runs.js";
import { addStageTry, clearedStage, needsStageHelp, stageStars } from "./stages.js";
import {
  addRecent,
  callRival,
  settleVersus,
  type Rival,
  type RivalLevel,
  type VersusResult,
} from "./versus.js";

export type MatchMode = "rush" | "stage" | "versus";

/** 시작한 한 판. 끝날 때 같은 것을 돌려받아 셈한다. */
export interface Match {
  id: string;
  mode: MatchMode;
  /** 판에 나올 인형의 순서를 정한다 */
  seed: string;
  startedAtMs: number;
  /** 도전 중인 월드 스테이지 */
  stage: number | null;
  /** 겨루는 상대 */
  rival: Rival | null;
  /** 하트를 쓰고 시작했는지 */
  paid: boolean;
  /** 화면이 붙인 요청 번호. 같은 번호로 다시 부탁하면 같은 판을 준다 */
  request?: string;
}

/** 끝난 판에서 화면이 알려 주는 것 */
export interface RunReport extends RunRecord {
  specialCreates: number;
  missionDone: boolean;
  /** 뽑은 인형을 동물마다 센 것 */
  haul: PerDoll;
}

/** 한 판으로 바뀐 것 */
export interface RunOutcome {
  xp: number;
  stars: number;
  dailyCompleted: boolean;
  streakGift: boolean;
  /** 0점이라 하트를 돌려줬다 */
  refunded: boolean;
  versus: VersusResult | null;
  stage: {
    stage: number;
    stars: number;
    /** 이 판 전까지의 별 */
    before: number;
    /** 다음 판에 도움이 붙는지 */
    help: boolean;
  } | null;
  /** 새로 만난 동물 */
  opened: CharacterId[];
  /** 모으기 선물을 받을 수 있게 된 동물 */
  gathered: CharacterId[];
}

const nothing: RunOutcome = {
  xp: 0,
  stars: 0,
  dailyCompleted: false,
  streakGift: false,
  refunded: false,
  versus: null,
  stage: null,
  opened: [],
  gathered: [],
};

export const NO_HEARTS = "하트가 부족해요. 채워지면 다시 할 수 있어요.";

/** 하트를 쓰고 판을 연다. 하트가 없으면 match는 null이다. */
export function openMatch(
  saved: Player,
  ask: { mode: MatchMode; stage?: number | null; level?: RivalLevel },
  made: { id: string; seed: string; random: number; paid: boolean },
  now = Date.now(),
): { player: Player; match: Match | null } {
  const { player } = refresh(saved, now);
  const { profile, records } = player;
  const { mode, stage = null, level = "normal" } = ask;
  const { id, seed, random, paid } = made;
  if (paid && profile.hearts < 1) return { player, match: null };
  return {
    player: paid ? { records, profile: changeHearts(profile, -1, now) } : player,
    match: {
      id,
      mode,
      seed,
      startedAtMs: now,
      stage: mode === "stage" ? stage : null,
      rival: mode === "versus" ? callRival(profile, records.recent, level, random) : null,
      paid,
    },
  };
}

/** 도중에 나간 판. 월드는 놓친 것으로, 대전은 진 것으로 친다. 쓴 하트는 돌려주지 않는다. */
export function quitMatch(saved: Player, match: Match, now = Date.now()) {
  const { player } = refresh(saved, now);
  let { profile, records } = player;
  let versus: VersusResult | null = null;
  if (match.stage)
    records = { ...records, misses: addStageTry(records.misses, match.stage, false) };
  if (match.rival) ({ profile, result: versus } = settleVersus(profile, match.rival, 0));
  return { player: { profile, records }, outcome: { ...nothing, versus } };
}

/** 끝난 판 하나로 바뀌는 모든 것을 한 번에 셈한다. */
export function finishMatch(
  saved: Player,
  match: Match,
  run: RunReport,
  now = Date.now(),
): { player: Player; outcome: RunOutcome } {
  const { player } = refresh(saved, now);
  let { profile, records } = player;
  const { stage, rival } = match;
  const score = clampInt(run.score);

  if (score <= 0) {
    // 가만히 있는 편이 나가는 것보다 유리하지 않게 대전은 0점도 진 것으로 친다
    if (rival) return quitMatch(player, match, now);
    if (match.paid) profile = changeHearts(profile, 1, now);
    return { player: { profile, records }, outcome: { ...nothing, refunded: match.paid } };
  }

  // 자정을 넘겨 끝나도 시작한 날의 도전을 한 것이다. 화면이 보여 준 도전도 그날 것이다
  const today = getTodayKey(match.startedAtMs);
  const quest = pickDailyMission(today, profile.bestScore);
  const dailyCompleted =
    !profile.completedDailyKeys.includes(today) && run[quest.metric] >= quest.goal;
  const base = runReward(run);
  const xp = profile.xp + base.xp;
  profile = addRun(profile, run, !stage);
  if (dailyCompleted) profile = { ...profile, ...completeDaily(profile, today) };
  const streakGift = dailyCompleted && profile.streak % STREAK_GIFT_DAYS === 0;
  const stars = base.stars + (dailyCompleted ? quest.rewardStars : 0);
  profile = applyReward(
    { ...profile, xp, level: levelFromXp(xp) },
    { stars, inventory: streakGift ? { hammer: 1 } : {} },
  );

  const dolls = addHaul(records.dolls, run.haul, profile.mainCharacter, today);
  records = {
    ...records,
    dolls: dolls.shelf,
    recent: stage ? records.recent : addRecent(records.recent, score),
    weekly: addWeeklyRun(records.weekly, { ...run, dolls: sumDolls(run.haul) }),
  };

  let versus: VersusResult | null = null;
  if (rival) ({ profile, result: versus } = settleVersus(profile, rival, score));

  let cleared: RunOutcome["stage"] = null;
  if (stage) {
    const earned = stageStars(stage, score);
    const before = records.stages.stars[stage] ?? 0;
    const { progress, rewardStars } = clearedStage(records.stages, stage, earned);
    const misses = addStageTry(records.misses, stage, earned > 0);
    profile = applyReward(profile, { stars: rewardStars });
    records = { ...records, stages: earned ? progress : records.stages, misses };
    cleared = { stage, stars: earned, before, help: needsStageHelp(misses, stage) };
  }

  const met = openReached(profile);
  return {
    player: { profile: met.profile, records },
    outcome: {
      ...nothing,
      xp: base.xp,
      stars,
      dailyCompleted,
      streakGift,
      versus,
      stage: cleared,
      opened: met.opened,
      gathered: dolls.gathered,
    },
  };
}
