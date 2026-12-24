import { isOnline } from "@/lib/firebaseConfig";
import { addDolls } from "@/lib/dolls";
import { recordGuildContribution } from "@/lib/guild";
import { sanitizeNickname, saveScore } from "@/lib/leaderboard";
import { openCharacters } from "@/lib/liveOps/characters";
import { giveStreakGift, recordWeeklyRun } from "@/lib/liveOps/missions";
import { clearStage, type StageProgress } from "@/lib/liveOps/stages";
import { finishMatch, type MatchStartResult, type ReplayMove } from "@/lib/matchSession";
import { recordRunProgress, refundHeart, type CharacterId, type PlayerProfile } from "@/lib/player";
import { logTelemetryEvent } from "@/lib/telemetry";
import {
  finishVersus,
  recordRecentScore,
  type VersusFinishResult,
  type VersusQueueResult,
} from "@/lib/versus";
import { stageStars } from "./goals";
import { needsHeart, type resolveRunReward } from "./rules";
import type { Rush, RushResult } from "./rush";

/** 한 판. 진행은 rush가 맡고, 여기에는 그 판을 저장하는 데 필요한 정보만 둔다. */
export interface Run {
  rush: Rush;
  match: MatchStartResult;
  versus: VersusQueueResult | null;
  /** 도전 중인 월드 스테이지 */
  stage: number | null;
  /** 여러 번 놓친 스테이지라 캡슐 하나를 더 넣은 판 */
  help: boolean;
  replay: ReplayMove[];
}

/**
 * 끝난 판을 차례로 저장한다. 하트와 별이 섞이지 않게 앞 단계의 프로필을 다음 단계로 넘긴다.
 * 정해지는 것부터 바로 알리고, 결과 화면에 남길 말을 돌려준다.
 */
export async function saveRun(
  { match, versus, stage, replay }: Omit<Run, "rush" | "help">,
  { score, maxCombo, feverCount, stats }: RushResult,
  reward: ReturnType<typeof resolveRunReward>,
  player: PlayerProfile | null,
  nickname: string,
  tell: {
    refunded: (profile: PlayerProfile) => void;
    saved: (profile: PlayerProfile) => void;
    versus: (result: VersusFinishResult) => void;
    stages: (progress: StageProgress) => void;
    opened: (animals: CharacterId[]) => void;
    /** 이 판으로 모으기 선물을 받을 수 있게 된 동물 */
    gathered: (animals: CharacterId[]) => void;
  },
): Promise<string> {
  const accepted = await finishMatch({
    matchId: match.matchId,
    playerUid: player?.uid,
    mode: match.mode,
    seed: match.seed,
    startedAtMs: match.startedAtMs,
    score,
    maxCombo,
    matchedCells: stats.matchedCells,
    specialTriggers: stats.specialTriggers,
    feverCount,
    rewards: { xp: reward.summary.xp, stars: reward.summary.stars },
    replay,
  }).then(
    (checked) => checked.accepted,
    () => false,
  );
  void logTelemetryEvent("match_finish", { mode: match.mode, score, maxCombo, accepted });

  if (score <= 0) {
    if (!needsHeart(match.mode)) return "0점은 저장하지 않아요.";
    if (player) tell.refunded(await refundHeart(player));
    return "0점은 저장하지 않아요. 하트를 돌려드렸어요.";
  }

  let trouble = accepted ? "" : "판 검증에 실패해서 보상을 받지 못했어요.";
  if (player && accepted) {
    let next: PlayerProfile | null = null;
    try {
      next = await recordRunProgress(player, reward.profile, {
        matchId: match.matchId,
        score,
        matchedCells: stats.matchedCells,
        maxCombo,
        specialTriggers: stats.specialTriggers,
        feverCount,
        ranked: !stage,
      });
    } catch {
      trouble = "보상을 저장하지 못했어요. 연결을 확인해 주세요.";
    }
    if (next) {
      // 여기부터는 하나가 실패해도 이미 저장한 판을 화면에 맞춘다
      try {
        const { haul, specialTriggers } = stats;
        const dolls = Object.values(haul).reduce((sum, count) => sum + count, 0);
        tell.gathered(addDolls(next, haul));
        if (!stage) recordRecentScore(next, score);
        await recordWeeklyRun(next, { score, dolls, maxCombo, specialTriggers, feverCount });
      } catch {
        trouble = "모은 인형과 미션을 저장하지 못했어요.";
      }
      if (reward.summary.streakGift && !isOnline(next))
        next = await giveStreakGift(next).catch(() => next!);
      if (versus) {
        try {
          const settled = await finishVersus(next, match.matchId, score);
          next = settled.profile;
          tell.versus(settled);
        } catch {
          trouble = "대전 결과를 확정하지 못했어요. 잠시 뒤 다시 확인해 주세요.";
        }
      }
      const stars = stage ? stageStars(stage, score) : 0;
      if (stage && stars > 0) {
        try {
          const cleared = await clearStage(next, { stageId: stage, stars, score });
          next = cleared.profile;
          tell.stages(cleared.progress);
        } catch {
          trouble = "스테이지 별을 저장하지 못했어요. 연결을 확인해 주세요.";
        }
      }
      await recordGuildContribution(next, score).catch(() => null);
      const dex = await openCharacters(next).catch(() => null);
      if (dex?.opened.length) {
        next = dex.profile;
        tell.opened(dex.opened);
      }
      tell.saved(next);
    }
  }

  if (stage) return trouble || "보상을 저장했어요";
  try {
    const entry = await saveScore({
      runId: match.matchId,
      playerUid: player?.uid,
      nickname: sanitizeNickname(nickname),
      score,
      maxCombo,
      feverCount,
    });
    if (trouble) return trouble;
    if (entry.savedOnline) return "주간 랭킹에 올렸어요";
    return isOnline(player)
      ? "연결이 불안정해서 이 기기에만 저장했어요"
      : "이 기기의 주간 랭킹에 저장했어요";
  } catch {
    return trouble || "랭킹에 올리지 못했어요. 연결을 확인해 주세요.";
  }
}
