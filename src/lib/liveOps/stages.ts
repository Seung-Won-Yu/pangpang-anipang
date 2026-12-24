import { isOnline } from "../firebaseConfig";
import { type PlayerProfile, persistPlayerProfile } from "../player";
import {
  callLiveOpsFunction,
  getFirebaseLiveOpsApi,
  localKey,
  markServerDown,
  parseJson,
} from "./server";

const LOCAL_STAGE_PREFIX = "ani-pang-stage-progress";

export interface StageProgress {
  chapter: string;
  currentStage: number;
  stars: Record<string, number>;
}

function normalizeStageProgress(raw: Partial<StageProgress> | null = null): StageProgress {
  const stars = Object.fromEntries(
    Object.entries(raw?.stars || {}).map(([stageId, value]) => [
      stageId,
      Math.min(3, Math.max(0, Math.round(Number(value) || 0))),
    ]),
  );
  return {
    chapter: typeof raw?.chapter === "string" ? raw.chapter : "ch1",
    currentStage: Math.max(1, Math.round(Number(raw?.currentStage) || 1)),
    stars,
  };
}

export async function getStageProgress(profile: PlayerProfile): Promise<StageProgress> {
  const fallback = normalizeStageProgress(
    parseJson(localStorage.getItem(localKey(LOCAL_STAGE_PREFIX, profile.uid)), null),
  );
  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<Record<string, never>, { progress: StageProgress }>(
      "getStageProgress",
      {},
    );
    if (result?.progress) return normalizeStageProgress(result.progress);
    const api = await getFirebaseLiveOpsApi(true);
    if (!api) return fallback;
    const { db, doc, getDoc } = api;
    const snapshot = await getDoc(doc(db, "stageProgress", profile.uid));
    return normalizeStageProgress(snapshot.exists() ? snapshot.data() : null);
  } catch {
    markServerDown();
    return fallback;
  }
}

const LOCAL_STAGE_MISS_PREFIX = "ani-pang-stage-misses";

/** 같은 스테이지에서 이만큼 이어서 놓치면 다음 판을 도와준다 */
const MISSES_FOR_HELP = 2;

function readStageMisses(profile: PlayerProfile): Record<string, number> {
  const raw: unknown = parseJson(
    localStorage.getItem(localKey(LOCAL_STAGE_MISS_PREFIX, profile.uid)),
    null,
  );
  return raw && typeof raw === "object" ? (raw as Record<string, number>) : {};
}

export const needsStageHelp = (profile: PlayerProfile, stage: number) =>
  (Number(readStageMisses(profile)[stage]) || 0) >= MISSES_FOR_HELP;

/** 통과하면 다시 0부터 센다. 다음 판에 도움이 붙는지 돌려준다. */
export function recordStageTry(profile: PlayerProfile, stage: number, passed: boolean) {
  const misses = readStageMisses(profile);
  misses[stage] = passed ? 0 : (Number(misses[stage]) || 0) + 1;
  localStorage.setItem(localKey(LOCAL_STAGE_MISS_PREFIX, profile.uid), JSON.stringify(misses));
  return misses[stage] >= MISSES_FOR_HELP;
}

/** 스테이지 별 하나에 주는 별(재화). */
export const STAGE_STAR_REWARD = 25;

export async function clearStage(
  profile: PlayerProfile,
  input: { stageId: number; stars: number; score: number },
) {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<
      { stageId: number; stars: number },
      { profile: PlayerProfile; progress: StageProgress; rewards: { stars: number } }
    >("clearStage", { stageId: input.stageId, stars: input.stars });
    if (result) return result;
  }

  const current = await getStageProgress(profile);
  const stageId = String(input.stageId);
  const earnedStars = Math.min(3, Math.max(0, Math.round(input.stars)));
  const nextStars = {
    ...current.stars,
    [stageId]: Math.max(current.stars[stageId] || 0, earnedStars),
  };
  const rewardStars =
    Math.max(0, nextStars[stageId] - (current.stars[stageId] || 0)) * STAGE_STAR_REWARD;
  const nextProgress = normalizeStageProgress({
    ...current,
    currentStage:
      earnedStars > 0 && input.stageId >= current.currentStage
        ? input.stageId + 1
        : current.currentStage,
    stars: nextStars,
  });
  const nextProfile = { ...profile, stars: profile.stars + rewardStars };

  localStorage.setItem(localKey(LOCAL_STAGE_PREFIX, profile.uid), JSON.stringify(nextProgress));
  await persistPlayerProfile(nextProfile);

  return { progress: nextProgress, profile: nextProfile, rewards: { stars: rewardStars } };
}
