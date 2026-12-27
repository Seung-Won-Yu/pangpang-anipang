/** 날짜는 모두 한국 시간으로 센다. 기기의 시간대가 달라도 하루가 같은 때에 바뀐다. */
const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `2026-12-24`처럼 적은 오늘 */
export const getTodayKey = (now = Date.now()) => keyOf(now + KST_MS);

/** 하루에 1씩 커지는 수. 날마다 돌아가며 고를 때 쓴다 */
export const dayNumber = (dayKey = getTodayKey()) => Date.parse(dayKey) / DAY_MS;

export const previousDayKey = (dayKey: string) => keyOf(Date.parse(dayKey) - DAY_MS);

/** `2026-W52`처럼 적은 이번 주. 월요일에 바뀌고, 목요일이 든 해의 주로 센다. */
export function getWeekKey(now = Date.now()) {
  const day = Date.parse(getTodayKey(now));
  const thursday = day + (4 - (new Date(day).getUTCDay() || 7)) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * DAY_MS)) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** 다음 날과 다음 월요일이 시작되는 시각 */
export const nextDayIso = (dayKey: string) =>
  new Date(Date.parse(dayKey) + DAY_MS - KST_MS).toISOString();

export function nextWeekIso(dayKey: string) {
  const day = Date.parse(dayKey);
  const daysLeft = 8 - (new Date(day).getUTCDay() || 7);
  return new Date(day + daysLeft * DAY_MS - KST_MS).toISOString();
}
