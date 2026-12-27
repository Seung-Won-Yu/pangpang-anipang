import { useSyncExternalStore } from "react";
import { getTodayKey } from "@shared/calendar";
import { getNextHeartAt, recoverHearts, type PlayerProfile } from "@shared/player";

/** 1초마다 가는 시계 하나를 모두가 함께 본다. 값이 바뀐 곳만 다시 그린다. */
let now = Date.now();
let timer = 0;
const watchers = new Set<() => void>();
const tick = () => {
  now = Date.now();
  watchers.forEach((run) => run());
};
const watch = (run: () => void) => {
  if (!watchers.size) {
    timer = window.setInterval(tick, 1000);
    // 다른 앱에 다녀오는 사이 하트가 차거나 날이 바뀌었을 수 있다
    document.addEventListener("visibilitychange", tick);
  }
  watchers.add(run);
  return () => {
    watchers.delete(run);
    if (watchers.size) return;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
};
const useClock = <T>(read: (now: number) => T) =>
  useSyncExternalStore(watch, () => {
    if (!watchers.size) now = Date.now();
    return read(now);
  });

export const useToday = () => useClock(getTodayKey);

/** 지금 가진 하트. 기다리는 동안 찬 것까지 센다. */
export const useHearts = (profile: PlayerProfile | null) =>
  useClock((at) => (profile ? recoverHearts(profile, at).hearts : 0));

/** 다음 하트까지 남은 시간. `7:59`처럼 적고, 가득이면 null */
export const useHeartWait = (profile: PlayerProfile | null) =>
  useClock((at) => {
    if (!profile) return null;
    const next = getNextHeartAt(recoverHearts(profile, at));
    if (next === null) return null;
    // 방금 쓴 하트는 시계보다 조금 앞선 시각에 저장돼 있다
    const left = Math.max(0, Math.ceil((next - Math.max(at, profile.lastHeartAt)) / 1000));
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  });
