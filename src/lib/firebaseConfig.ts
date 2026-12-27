export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** 온라인을 끈 빌드에서는 상수 false가 되어 서버와 주고받는 코드가 번들에서 빠진다. */
export const isFirebaseConfigured: boolean =
  import.meta.env.VITE_FIREBASE_ENABLED !== "false" &&
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/** 진짜 Firebase 대신 이 컴퓨터의 에뮬레이터에 붙는다 */
export const useEmulators = import.meta.env.VITE_FIREBASE_EMULATORS === "true";

/** 기록을 서버에 두는 계정인가 */
export const isOnline = (profile: { authMode: "firebase" | "local" } | null | undefined): boolean =>
  isFirebaseConfigured && profile?.authMode === "firebase";
