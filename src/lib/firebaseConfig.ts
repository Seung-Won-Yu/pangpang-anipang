export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const firebaseEnabledFlag = import.meta.env.VITE_FIREBASE_ENABLED;
const firebaseFunctionsFlag = import.meta.env.VITE_FIREBASE_USE_FUNCTIONS;

/** 온라인을 끈 빌드에서는 상수 false가 되어, 서버와 주고받는 코드가 번들에서 빠진다. */
export const isFirebaseConfigured: boolean =
  firebaseEnabledFlag !== "false" &&
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export const useFirebaseFunctions = firebaseFunctionsFlag === "true";

/** 기록을 서버에 두는 계정인가 */
export const isOnline = (profile: { authMode: "firebase" | "local" } | null | undefined): boolean =>
  isFirebaseConfigured && profile?.authMode === "firebase";
