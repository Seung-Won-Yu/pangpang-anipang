import { HttpsError, type FunctionsErrorCode } from "firebase-functions/v2/https";

/** 클라이언트가 보낸 값. 무엇이든 들어올 수 있으므로 쓰기 전에 확인한다. */
export type Input = Record<string, unknown>;

/** 화면에 그대로 보이는 말로 거절한다 */
export function deny(code: FunctionsErrorCode, message: string): never {
  throw new HttpsError(code, message);
}

export const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/** 문서 주소에 넣어도 되는 id. 빗금이 들어가면 다른 문서를 가리킬 수 있다. */
export function docId(value: unknown, what = "값을") {
  if (typeof value === "string" && /^[A-Za-z0-9:_-]{4,128}$/.test(value)) return value;
  return deny("invalid-argument", `${what} 찾지 못했어요.`);
}

export const env = (name: string) => process.env[name]?.trim() ?? "";
export const envList = (name: string) =>
  env(name)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
