import { isFirebaseConfigured, useFirebaseFunctions } from "../firebaseConfig";
import type { SeasonCurrent } from "./season";
import type { ShopItem } from "./shop";

let firebaseUnavailable = false;

/** 서버에 한 번 못 닿으면 이 방문 동안은 기기 기록으로 돈다. */
export const markServerDown = () => {
  firebaseUnavailable = true;
};

let liveOpsConfigPromise: Promise<LiveOpsConfig | null> | null = null;

interface LiveOpsConfig {
  season: SeasonCurrent;
  shopItems: ShopItem[];
  eventBanners: unknown[];
  experiments: Record<string, string>;
  fetchedAt: string;
}

export async function getFirebaseLiveOpsApi(requireAuth = false) {
  if (!isFirebaseConfigured || firebaseUnavailable) return null;
  const [firestore, firebase] = await Promise.all([
    import("firebase/firestore"),
    import("../firebase"),
  ]);
  if (!firebase.db) return null;
  if (requireAuth && !firebase.auth?.currentUser) return null;
  return { ...firestore, auth: firebase.auth, db: firebase.db };
}

export async function callLiveOpsFunction<Input, Output>(name: string, data: Input) {
  if (!isFirebaseConfigured || !useFirebaseFunctions) return null;
  const [functionsApi, firebase] = await Promise.all([
    import("firebase/functions"),
    import("../firebase"),
  ]);
  if (!firebase.firebaseApp || !firebase.auth?.currentUser) return null;
  const fn = functionsApi.httpsCallable<Input, Output>(
    functionsApi.getFunctions(firebase.firebaseApp),
    name,
  );
  const result = await fn(data);
  return result.data;
}

export async function getLiveOpsConfigCached() {
  if (!liveOpsConfigPromise) {
    liveOpsConfigPromise = callLiveOpsFunction<Record<string, never>, LiveOpsConfig>(
      "getLiveOpsConfig",
      {},
    ).catch(() => null);
  }
  return liveOpsConfigPromise;
}

export function localKey(prefix: string, uid: string) {
  return `${prefix}:${uid}`;
}

export function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
