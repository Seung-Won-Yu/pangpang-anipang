import { dayNumber, getTodayKey, getWeekKey, previousDayKey } from "../calendar";
import { isOnline } from "../firebaseConfig";
import { type PlayerProfile, persistPlayerProfile } from "../player";
import {
  callLiveOpsFunction,
  getFirebaseLiveOpsApi,
  localKey,
  markServerDown,
  parseJson,
} from "./server";

const LOCAL_CHECKIN_PREFIX = "ani-pang-checkin";

const LOCAL_WEEKLY_MISSION_PREFIX = "ani-pang-weekly-mission";

export interface DailyCheckinStatus {
  currentDay: number;
  claimed: number[];
  claimedToday: boolean;
  rewards: { day: number; stars: number; label: string }[];
}

type DailyMissionMetric = "score" | "maxCombo" | "specialTriggers" | "feverCount";

type MissionAggregate = "max" | "sum";

export interface DailyMission {
  id: string;
  title: string;
  metric: DailyMissionMetric;
  goal: number;
  rewardStars: number;
}

export interface DailyMissionStatus {
  mission: DailyMission;
  claimed: boolean;
}

interface WeeklyMission extends Omit<DailyMission, "metric"> {
  metric: DailyMissionMetric | "dolls";
  aggregate: MissionAggregate;
}

interface WeeklyMissionItemStatus {
  mission: WeeklyMission;
  progress: number;
  claimed: boolean;
  completed: boolean;
  rewards: { stars: number };
}

export interface WeeklyMissionStatus {
  weekKey: string;
  missions: WeeklyMissionItemStatus[];
}

interface WeeklyMissionClaimResult {
  profile: PlayerProfile;
  status: WeeklyMissionStatus;
  granted: boolean;
  rewards: { stars: number };
  message: string;
}

const checkinRewards = [
  { day: 1, stars: 20, label: "별 20" },
  { day: 2, stars: 30, label: "별 30" },
  { day: 3, stars: 40, label: "별 40" },
  { day: 4, stars: 60, label: "별 60" },
  { day: 5, stars: 80, label: "별 80" },
  { day: 6, stars: 100, label: "별 100" },
  { day: 7, stars: 150, label: "별 150" },
];

/** 최고 점수가 이만큼이면 오늘의 도전이 어려워진다 */
const HARD_FROM = 150_000;

const dailyMissions: DailyMission[] = [
  {
    id: "score-12000",
    title: "12,000점 넘기기",
    metric: "score",
    goal: 12000,
    rewardStars: 40,
  },
  {
    id: "combo-6",
    title: "6콤보 잇기",
    metric: "maxCombo",
    goal: 6,
    rewardStars: 35,
  },
  {
    id: "special-3",
    title: "특수 인형 3번 쓰기",
    metric: "specialTriggers",
    goal: 3,
    rewardStars: 35,
  },
  {
    id: "fever-1",
    title: "피버 한 번 켜기",
    metric: "feverCount",
    goal: 1,
    rewardStars: 30,
  },
];

const weeklyMissions: WeeklyMission[] = [
  {
    id: "weekly-score-50000",
    title: "주간 누적 50,000점",
    metric: "score",
    goal: 50000,
    rewardStars: 120,
    aggregate: "sum",
  },
  {
    id: "weekly-special-25",
    title: "특수 인형 25번 쓰기",
    metric: "specialTriggers",
    goal: 25,
    rewardStars: 90,
    aggregate: "sum",
  },
  {
    id: "weekly-combo-10",
    title: "10콤보 잇기",
    metric: "maxCombo",
    goal: 10,
    rewardStars: 80,
    aggregate: "max",
  },
];

/** 기기에만 저장할 때의 주간 미션. 한 주에 열 판 안팎이면 채워지게 잡았다. */
const localWeeklyMissions: WeeklyMission[] = [
  {
    id: "weekly-dolls",
    title: "인형 3,000개 뽑기",
    metric: "dolls",
    goal: 3000,
    rewardStars: 120,
    aggregate: "sum",
  },
  {
    id: "weekly-special",
    title: "특수 인형 80번 쓰기",
    metric: "specialTriggers",
    goal: 80,
    rewardStars: 90,
    aggregate: "sum",
  },
  {
    id: "weekly-combo",
    title: "한 판에 30콤보",
    metric: "maxCombo",
    goal: 30,
    rewardStars: 80,
    aggregate: "max",
  },
];

function normalizeCheckin(
  raw: Partial<DailyCheckinStatus> & {
    lastClaimedKey?: string;
    cycleDay?: number;
  } = {},
): DailyCheckinStatus & { lastClaimedKey: string; cycleDay: number } {
  const today = getTodayKey();
  const lastClaimedKey = typeof raw.lastClaimedKey === "string" ? raw.lastClaimedKey : "";
  const claimedToday = lastClaimedKey === today;
  const previous = previousDayKey(today);
  const baseDay = lastClaimedKey === previous || claimedToday ? Number(raw.cycleDay) || 1 : 0;
  // 일곱째 날 다음은 다시 첫째 날이고, 하루를 빠져도 첫째 날부터 센다
  const currentDay = claimedToday ? Math.min(7, baseDay) : (baseDay % 7) + 1;
  // 이어서 온 날만 도장이 남으므로 저장된 목록 대신 며칠째인지로 정한다
  const claimed = Array.from({ length: currentDay - Number(!claimedToday) }, (_, i) => i + 1);
  return {
    currentDay,
    claimed,
    claimedToday,
    rewards: checkinRewards,
    lastClaimedKey,
    // 마지막으로 받은 날의 순서. 이 값을 다시 정리해도 날이 넘어가지 않아야 한다
    cycleDay: claimedToday ? currentDay : baseDay,
  };
}

/** 잘하는 사람의 오늘의 도전. 어쩌다 한 판이 아니라 마음먹은 한 판이 필요하다. */
function hardMissions(best: number): DailyMission[] {
  const goal = Math.floor((best * 0.8) / 10_000) * 10_000;
  const hard = (id: string, title: string, metric: DailyMissionMetric, goal: number) => ({
    id,
    title,
    metric,
    goal,
    rewardStars: 60,
  });
  return [
    hard("hard-score", `${goal.toLocaleString("en-US")}점 넘기기`, "score", goal),
    hard("hard-combo", "25콤보 잇기", "maxCombo", 25),
    hard("hard-special", "특수 인형 8번 쓰기", "specialTriggers", 8),
    hard("hard-fever", "피버 네 번 켜기", "feverCount", 4),
  ];
}

/** 오늘의 도전. 날마다 종류가 바뀌고, 최고 점수가 높으면 목표도 높다. */
export function pickDailyMission(today: string, best: number) {
  const list = best >= HARD_FROM ? hardMissions(best) : dailyMissions;
  return list[dayNumber(today) % list.length];
}

function normalizeWeeklyMissionStatus(
  raw: {
    weekKey?: string;
    missions?: Array<Partial<WeeklyMissionItemStatus> & { missionId?: string }>;
  } = {},
  list = weeklyMissions,
): WeeklyMissionStatus {
  const currentWeek = getWeekKey();
  const sameWeek = raw.weekKey === currentWeek;
  const rawMissions = Array.isArray(raw.missions) && sameWeek ? raw.missions : [];
  return {
    weekKey: currentWeek,
    missions: list.map((mission) => {
      const rawItem = rawMissions.find(
        (item) => item.mission?.id === mission.id || item.missionId === mission.id,
      );
      const progress = Math.max(0, Math.round(Number(rawItem?.progress) || 0));
      const claimed = rawItem?.claimed === true;
      return {
        mission,
        progress: Math.min(mission.goal, progress),
        claimed,
        completed: claimed || progress >= mission.goal,
        rewards: { stars: mission.rewardStars },
      };
    }),
  };
}

export async function getDailyCheckinStatus(profile: PlayerProfile): Promise<DailyCheckinStatus> {
  const fallback = normalizeCheckin(
    parseJson(localStorage.getItem(localKey(LOCAL_CHECKIN_PREFIX, profile.uid)), {}),
  );
  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<Record<string, never>, DailyCheckinStatus>(
      "getDailyCheckinStatus",
      {},
    );
    if (result) return normalizeCheckin(result);
    const api = await getFirebaseLiveOpsApi(true);
    if (!api) return fallback;
    const { db, doc, getDoc } = api;
    const snapshot = await getDoc(doc(db, "dailyCheckins", profile.uid));
    return normalizeCheckin(snapshot.exists() ? snapshot.data() : {});
  } catch {
    markServerDown();
    return fallback;
  }
}

export async function claimDailyCheckin(profile: PlayerProfile) {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<
      Record<string, never>,
      {
        profile: PlayerProfile;
        status: { currentDay: number; claimed: number[]; claimedToday: boolean };
        rewards: { stars: number };
      }
    >("claimDailyCheckin", {});
    if (result) {
      return {
        profile: result.profile,
        status: normalizeCheckin({
          lastClaimedKey: result.status.claimedToday ? getTodayKey() : "",
          cycleDay: result.status.currentDay,
        }),
        rewards: result.rewards,
      };
    }
  }

  const today = getTodayKey();
  const status = normalizeCheckin(await getDailyCheckinStatus(profile));
  if (status.claimedToday) return { status, profile, rewards: { stars: 0 } };

  const reward = checkinRewards[status.currentDay - 1] || checkinRewards[0];
  const nextStatus = normalizeCheckin({
    lastClaimedKey: today,
    cycleDay: status.currentDay,
  });
  const nextProfile = { ...profile, stars: profile.stars + reward.stars };

  localStorage.setItem(localKey(LOCAL_CHECKIN_PREFIX, profile.uid), JSON.stringify(nextStatus));
  await persistPlayerProfile(nextProfile);

  return { status: nextStatus, profile: nextProfile, rewards: { stars: reward.stars } };
}

export async function getDailyMissionStatus(profile: PlayerProfile): Promise<DailyMissionStatus> {
  const today = getTodayKey();
  const mission = pickDailyMission(today, profile.bestScore);
  const claimed = profile.completedDailyKeys.includes(today);
  const fallback = { mission, claimed };
  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<Record<string, never>, DailyMissionStatus>(
      "getDailyMissionStatus",
      {},
    );
    return result ? { mission: result.mission, claimed: result.claimed } : fallback;
  } catch {
    markServerDown();
    return fallback;
  }
}

export async function getWeeklyMissionStatus(profile: PlayerProfile): Promise<WeeklyMissionStatus> {
  const fallback = normalizeWeeklyMissionStatus(
    parseJson(localStorage.getItem(localKey(LOCAL_WEEKLY_MISSION_PREFIX, profile.uid)), {}),
    isOnline(profile) ? weeklyMissions : localWeeklyMissions,
  );
  try {
    if (!isOnline(profile)) return fallback;
    const result = await callLiveOpsFunction<Record<string, never>, WeeklyMissionStatus>(
      "getWeeklyMissionStatus",
      {},
    );
    return result ? normalizeWeeklyMissionStatus(result) : fallback;
  } catch {
    markServerDown();
    return fallback;
  }
}

/** 끝난 판을 이번 주 미션에 쌓는다. 온라인 계정의 진행은 서버가 센다. */
export async function recordWeeklyRun(
  profile: PlayerProfile,
  run: Record<WeeklyMission["metric"], number>,
) {
  if (isOnline(profile)) return;
  const status = await getWeeklyMissionStatus(profile);
  const missions = status.missions.map((item) => {
    const { metric, aggregate, goal } = item.mission;
    const value = aggregate === "sum" ? item.progress + run[metric] : run[metric];
    const progress = Math.min(goal, Math.max(item.progress, value));
    return { ...item, progress, completed: item.claimed || progress >= goal };
  });
  localStorage.setItem(
    localKey(LOCAL_WEEKLY_MISSION_PREFIX, profile.uid),
    JSON.stringify({ ...status, missions }),
  );
}

export async function claimWeeklyMission(
  profile: PlayerProfile,
  missionId: string,
): Promise<WeeklyMissionClaimResult> {
  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<{ missionId: string }, WeeklyMissionClaimResult>(
      "claimWeeklyMission",
      { missionId },
    );
    if (result) return result;
  }

  const status = await getWeeklyMissionStatus(profile);
  const missionStatus = status.missions.find((item) => item.mission.id === missionId);
  if (!missionStatus) throw new Error("주간 미션을 찾지 못했어요.");
  if (missionStatus.claimed || !missionStatus.completed) {
    return {
      profile,
      status,
      granted: false,
      rewards: { stars: 0 },
      message: missionStatus.claimed
        ? "주간 미션 보상은 이미 받았어요."
        : "아직 주간 미션을 완료하지 못했어요.",
    };
  }

  const nextProfile = { ...profile, stars: profile.stars + missionStatus.rewards.stars };
  const nextStatus = {
    ...status,
    missions: status.missions.map((item) =>
      item.mission.id === missionId ? { ...item, claimed: true, completed: true } : item,
    ),
  };
  localStorage.setItem(
    localKey(LOCAL_WEEKLY_MISSION_PREFIX, profile.uid),
    JSON.stringify(nextStatus),
  );
  await persistPlayerProfile(nextProfile);
  return {
    profile: nextProfile,
    status: nextStatus,
    granted: true,
    rewards: { stars: missionStatus.rewards.stars },
    message: `주간 미션 +${missionStatus.rewards.stars}별`,
  };
}

/** 오늘의 도전을 이만큼 이어서 해낼 때마다 해머를 준다 */
export const STREAK_GIFT_DAYS = 7;

export async function giveStreakGift(profile: PlayerProfile) {
  const { inventory } = profile;
  const next = { ...profile, inventory: { ...inventory, hammer: (inventory.hammer || 0) + 1 } };
  await persistPlayerProfile(next);
  return next;
}
