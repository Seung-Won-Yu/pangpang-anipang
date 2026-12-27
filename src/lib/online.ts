import type { FirebaseError } from "firebase/app";
import { REGION, type Api, type ApiName } from "@shared/api";
import type { AuthProviderId } from "@shared/player";
import { firebaseConfig, isFirebaseConfigured, useEmulators } from "./firebaseConfig";

/** Firebase는 온라인을 켠 빌드에서만, 처음 쓸 때 받는다. */
async function load() {
  // 온라인을 끈 빌드에서는 이 아래가 통째로 빠진다
  if (!isFirebaseConfigured) throw new Error("온라인이 꺼져 있어요.");
  const [{ initializeApp }, auth, functions] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/functions"),
  ]);
  const app = initializeApp(firebaseConfig);
  const session = auth.getAuth(app);
  const server = functions.getFunctions(app, REGION);
  if (useEmulators) {
    auth.connectAuthEmulator(session, "http://127.0.0.1:9099", { disableWarnings: true });
    functions.connectFunctionsEmulator(server, "127.0.0.1", 5001);
  }
  return { auth, session, server, httpsCallable: functions.httpsCallable };
}
let loading: ReturnType<typeof load> | null = null;
const connect = () =>
  (loading ??= load().catch((error: unknown) => {
    // 다음에 부를 때 다시 받는다
    loading = null;
    throw error;
  }));

/** 서버가 받아 보고 거절한 일. 다시 보내도 답이 같다. 그 밖의 오류는 닿지 못한 것이다. */
export class Refused extends Error {
  code: string;
  constructor(message: string, code = "") {
    super(message);
    this.code = code;
  }
}

/** 서버가 알려 준 이유는 우리말로 온다. 그 밖의 오류는 연결 문제로 알린다. */
const reasonOf = (error: unknown) => {
  const { message: told = "", code } = (error ?? {}) as Partial<FirebaseError>;
  if (!/[가-힣]/.test(told)) return new Error("연결이 불안정해요. 잠시 뒤에 다시 해 주세요.");
  const again = ["functions/internal", "functions/unavailable", "functions/resource-exhausted"];
  return again.includes(code ?? "") ? new Error(told) : new Refused(told, code);
};

/** 서버 함수를 부른다. 실패하면 그대로 보여 줄 수 있는 문구를 담아 던진다. */
export async function call<Name extends ApiName>(
  name: Name,
  data: Api[Name][0],
): Promise<Api[Name][1]> {
  try {
    const { server, httpsCallable } = await connect();
    return (await httpsCallable<Api[Name][0], Api[Name][1]>(server, name)(data)).data;
  } catch (error) {
    throw reasonOf(error);
  }
}

/** 쓰던 계정으로, 없으면 익명 계정으로 들어가 기록을 받는다. */
export async function signIn(nickname: string) {
  const { auth, session } = await connect();
  // 저장된 로그인을 읽기 전에 익명으로 들어가면 이어 둔 계정을 잃는다
  await session.authStateReady();
  if (!session.currentUser) await auth.signInAnonymously(session);
  return call("signIn", { nickname }).catch(async (error: unknown) => {
    if (!(error instanceof Refused) || error.code !== "functions/unauthenticated") throw error;
    // 다른 기기에서 지우거나 옮긴 계정이다. 새 계정으로 다시 들어간다
    await auth.signOut(session);
    await auth.signInAnonymously(session);
    return call("signIn", { nickname });
  });
}

export async function signOut() {
  const { auth, session } = await connect();
  await auth.signOut(session);
}

export type SocialProvider = Exclude<AuthProviderId, "anonymous">;

const LINK_FAILED: Record<string, string> = {
  "auth/credential-already-in-use": "이미 다른 기록에 이어진 계정이에요.",
  "auth/email-already-in-use": "이미 다른 기록에 이어진 계정이에요.",
  "auth/popup-closed-by-user": "계정 잇기를 그만뒀어요.",
  "auth/cancelled-popup-request": "계정 잇기를 그만뒀어요.",
  "auth/popup-blocked": "팝업이 막혀 있어요. 팝업을 허용하고 다시 눌러 주세요.",
};

/** 소셜 계정을 지금 기록에 잇는다. */
export async function linkAccount(id: SocialProvider) {
  const { auth, session } = await connect();
  if (!session.currentUser) throw reasonOf(null);
  const provider = id === "google.com" ? new auth.GoogleAuthProvider() : new auth.OAuthProvider(id);
  if (provider instanceof auth.GoogleAuthProvider)
    provider.setCustomParameters({ prompt: "select_account" });
  try {
    await auth.linkWithPopup(session.currentUser, provider);
  } catch (error) {
    const { code } = error as FirebaseError;
    // 이미 이어 뒀는데 기록에만 빠졌으면 아래에서 맞춘다
    if (code !== "auth/provider-already-linked")
      throw new Error(LINK_FAILED[code] ?? "계정을 잇지 못했어요. 잠시 뒤에 다시 해 주세요.");
  }
  return call("syncProviders", {});
}

/** 어떤 기능이 쓰이는지 센다. 실패해도 게임에는 아무 일도 없다. */
export function track(name: string, data: Record<string, string | number | boolean> = {}) {
  if (isFirebaseConfigured) void call("logEvent", { name, data }).catch(() => {});
}
