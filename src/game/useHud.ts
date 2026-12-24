import { useSyncExternalStore } from "react";
import type { Hud, Rush } from "./rush";

/** HUD에서 필요한 값 하나만 구독한다. 그 값이 바뀔 때만 다시 그린다. */
export function useHud<T>(rush: Rush, pick: (hud: Hud) => T): T {
  return useSyncExternalStore(rush.subscribeHud, () => pick(rush.getHud()));
}
