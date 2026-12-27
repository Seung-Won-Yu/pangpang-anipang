import { db, serverNow } from "../core/firebase.js";
import { limitRate } from "../core/guards.js";
import { deny, type Input } from "../core/input.js";

const EVENTS = [
  "session_start",
  "purchase",
  "tutorial_step",
  "mission_claim",
  "daily_claim",
  "doll_claim",
  "pass_claim",
];
const KEEP_MS = 180 * 86_400_000;

/** 어떤 기능이 쓰이는지 센다. 짧은 숫자·참거짓·글자만 받는다. */
export async function logEvent(uid: string, { name, data }: Input) {
  if (!EVENTS.includes(String(name))) return deny("invalid-argument", "모르는 기록이에요.");
  await limitRate(uid, "events", 300, 60 * 60_000);
  const values = Object.entries(data && typeof data === "object" ? data : {})
    .filter(([key]) => /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(key))
    .slice(0, 12)
    .flatMap(([key, value]) => {
      if (typeof value === "string") return [[key, value.slice(0, 120)]];
      return typeof value === "boolean" || Number.isFinite(value) ? [[key, value]] : [];
    });
  await db.collection("events").add({
    uid,
    name,
    data: Object.fromEntries(values),
    createdAt: serverNow(),
    expireAt: new Date(Date.now() + KEEP_MS),
  });
  return { logged: true as const };
}
