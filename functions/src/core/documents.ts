import type { DocumentReference, Query, WriteBatch } from "firebase-admin/firestore";
import { db } from "./firebase.js";

export function toMillis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (value && typeof value === "object" && "toMillis" in value)
    return (value.toMillis as () => number)();
  return null;
}

/** 내보내기에 넣게 시각을 글자로 바꾼다 */
export function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (!value || typeof value !== "object") return value;
  const at = toMillis(value);
  if (at !== null) return new Date(at).toISOString();
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
}

/** 한 번에 쓸 수 있는 만큼씩 나눠 쓴다. 같은 문서는 한 번만 다룬다. */
export async function eachDoc(
  refs: DocumentReference[],
  write: (batch: WriteBatch, ref: DocumentReference) => void,
) {
  const unique = [...new Map(refs.map((ref) => [ref.path, ref])).values()];
  for (let i = 0; i < unique.length; i += 400) {
    const batch = db.batch();
    for (const ref of unique.slice(i, i + 400)) write(batch, ref);
    await batch.commit();
  }
}

export const deleteAll = (refs: DocumentReference[]) =>
  eachDoc(refs, (batch, ref) => batch.delete(ref));

/** 조건에 맞는 문서를 남김없이 찾는다 */
export async function refsOf(query: Query) {
  return (await query.select().get()).docs.map(({ ref }) => ref);
}
