import { useState } from "react";

/** 이 기기에만 저장하는 켜고 끄기. 열쇠 이름은 예전 저장 기록과 이어진다. */
const KEYS = {
  sound: "anipang-sound-v1",
  music: "anipang-music-v1",
  haptic: "anipang-haptic-v1",
} as const;
export type PrefKey = keyof typeof KEYS;

const read = (key: PrefKey) => {
  try {
    return localStorage.getItem(KEYS[key]) !== "0";
  } catch {
    return true;
  }
};
const values: Record<PrefKey, boolean> = {
  sound: read("sound"),
  music: read("music"),
  haptic: read("haptic"),
};
const watchers = new Set<(key: PrefKey) => void>();

export const pref = (key: PrefKey) => values[key];

export function setPref(key: PrefKey, on: boolean) {
  values[key] = on;
  try {
    localStorage.setItem(KEYS[key], on ? "1" : "0");
  } catch {
    // 저장이 막힌 환경에서는 이번 접속에만 적용된다
  }
  watchers.forEach((watch) => watch(key));
}

export function watchPrefs(watch: (key: PrefKey) => void) {
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
  };
}

export function usePref(key: PrefKey) {
  const [on, setOn] = useState(() => values[key]);
  const toggle = () => {
    setPref(key, !on);
    setOn(!on);
  };
  return [on, toggle] as const;
}

export const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;

export function vibrate(pattern: number | number[]) {
  if (canVibrate && values.haptic) navigator.vibrate(pattern);
}
