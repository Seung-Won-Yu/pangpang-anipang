import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** 헷갈리는 글자(0·O, 1·I)를 뺀 코드 */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const randomCode = (length: number) =>
  Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join("");
