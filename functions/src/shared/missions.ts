import { dayNumber, previousDayKey } from "./calendar.js";
import { clampInt } from "./player.js";

/* 출석 */

const CHECKIN_REWARDS = [20, 30, 40, 60, 80, 100, 150].map((stars, i) => ({
  day: i + 1,
  stars,
  label: `별 ${stars}`,
}));

/** 저장하는 값. 마지막으로 받은 날과, 그날이 며칠째였는지만 있으면 된다. */
export interface CheckinRecord {
  lastClaimedKey: string;
  cycleDay: number;
}

export interface CheckinStatus extends CheckinRecord {
  currentDay: number;
  claimed: number[];
  claimedToday: boolean;
  rewards: { day: number; stars: number; label: string }[];
}

export function checkinStatus(
  raw: Partial<CheckinRecord> | null | undefined,
  today: string,
): CheckinStatus {
  const lastClaimedKey = typeof raw?.lastClaimedKey === "string" ? raw.lastClaimedKey : "";
  const claimedToday = lastClaimedKey === today;
  const baseDay =
    claimedToday || lastClaimedKey === previousDayKey(today) ? clampInt(raw?.cycleDay, 1, 1, 7) : 0;
  // 일곱째 날 다음은 다시 첫째 날이고, 하루를 빠져도 첫째 날부터 센다
  const currentDay = claimedToday ? baseDay : (baseDay % 7) + 1;
  return {
    currentDay,
    // 이어서 온 날만 도장이 남으므로 저장된 목록 대신 며칠째인지로 정한다
    claimed: Array.from({ length: currentDay - Number(!claimedToday) }, (_, i) => i + 1),
    claimedToday,
    rewards: CHECKIN_REWARDS,
    lastClaimedKey,
    // 마지막으로 받은 날의 순서. 이 값을 다시 정리해도 날이 넘어가지 않아야 한다
    cycleDay: claimedToday ? currentDay : baseDay,
  };
}

/** 오늘 몫을 받은 뒤의 상태와 받은 별. 이미 받았으면 0. */
export function claimCheckin(raw: Partial<CheckinRecord> | null | undefined, today: string) {
  const status = checkinStatus(raw, today);
  if (status.claimedToday) return { status, stars: 0 };
  const { currentDay } = status;
  return {
    status: checkinStatus({ lastClaimedKey: today, cycleDay: currentDay }, today),
    stars: CHECKIN_REWARDS[currentDay - 1].stars,
  };
}

/* 오늘의 도전 */

type DailyMetric = "score" | "maxCombo" | "specialTriggers" | "feverCount";

export interface DailyMission {
  id: string;
  title: string;
  metric: DailyMetric;
  goal: number;
  rewardStars: number;
}

/** 최고 점수가 이만큼이면 오늘의 도전이 어려워진다 */
const HARD_FROM = 150_000;

const DAILY: readonly DailyMission[] = [
  {
    id: "score-12000",
    title: "12,000점 넘기기",
    metric: "score",
    goal: 12000,
    rewardStars: 40,
  },
  { id: "combo-6", title: "6콤보 잇기", metric: "maxCombo", goal: 6, rewardStars: 35 },
  {
    id: "special-3",
    title: "특수 인형 3번 쓰기",
    metric: "specialTriggers",
    goal: 3,
    rewardStars: 35,
  },
  { id: "fever-1", title: "피버 한 번 켜기", metric: "feverCount", goal: 1, rewardStars: 30 },
];

/** 잘하는 사람의 오늘의 도전. 어쩌다 한 판이 아니라 마음먹은 한 판이 필요하다. */
function hardDaily(best: number): DailyMission[] {
  const goal = Math.floor((best * 0.8) / 10_000) * 10_000;
  const hard = (id: string, title: string, metric: DailyMetric, goal: number) => ({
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
export function pickDailyMission(today: string, best: number): DailyMission {
  const list = best >= HARD_FROM ? hardDaily(best) : DAILY;
  return list[dayNumber(today) % list.length];
}

/** 오늘의 도전을 이만큼 이어서 해낼 때마다 해머를 준다 */
export const STREAK_GIFT_DAYS = 7;

/* 주간 미션. 한 주에 열 판 안팎이면 채워지게 잡았다. */

export interface WeeklyMission {
  id: string;
  title: string;
  metric: "dolls" | "specialTriggers" | "maxCombo";
  goal: number;
  rewardStars: number;
  aggregate: "max" | "sum";
}

const WEEKLY: readonly WeeklyMission[] = [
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

export interface WeeklyMissionStatus {
  weekKey: string;
  missions: {
    mission: WeeklyMission;
    progress: number;
    claimed: boolean;
    completed: boolean;
    rewards: { stars: number };
  }[];
}

/** 저장된 주간 미션을 읽는다. 지난주 기록이면 0부터 다시 센다. */
export function weeklyStatus(
  raw: { weekKey?: unknown; missions?: unknown } | null | undefined,
  week: string,
): WeeklyMissionStatus {
  const saved: { mission?: { id?: string }; progress?: number; claimed?: boolean }[] =
    raw?.weekKey === week && Array.isArray(raw.missions) ? raw.missions : [];
  return {
    weekKey: week,
    missions: WEEKLY.map((mission) => {
      const item = saved.find((entry) => entry?.mission?.id === mission.id);
      const progress = clampInt(item?.progress, 0, 0, mission.goal);
      const claimed = item?.claimed === true;
      return {
        mission,
        progress,
        claimed,
        completed: claimed || progress >= mission.goal,
        rewards: { stars: mission.rewardStars },
      };
    }),
  };
}

export const addWeeklyRun = (
  status: WeeklyMissionStatus,
  run: Record<WeeklyMission["metric"], number>,
): WeeklyMissionStatus => ({
  ...status,
  missions: status.missions.map((item) => {
    const { metric, aggregate, goal } = item.mission;
    const value = aggregate === "sum" ? item.progress + run[metric] : run[metric];
    const progress = Math.min(goal, Math.max(item.progress, value));
    return { ...item, progress, completed: item.claimed || progress >= goal };
  }),
});

/** 끝낸 주간 미션의 보상을 받는다. 아직이거나 이미 받았으면 별은 0. */
export function claimWeekly(status: WeeklyMissionStatus, missionId: string) {
  const item = status.missions.find(({ mission }) => mission.id === missionId);
  if (!item || item.claimed || !item.completed) {
    return {
      status,
      stars: 0,
      message: item?.claimed
        ? "주간 미션 보상은 이미 받았어요."
        : "아직 주간 미션을 완료하지 못했어요.",
    };
  }
  return {
    status: {
      ...status,
      missions: status.missions.map((entry) =>
        entry === item ? { ...entry, claimed: true } : entry,
      ),
    },
    stars: item.rewards.stars,
    message: `주간 미션 +${item.rewards.stars}별`,
  };
}
