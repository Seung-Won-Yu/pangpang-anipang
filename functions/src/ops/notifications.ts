import { FieldPath } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { sha256 } from "../core/crypto.js";
import { deleteAll } from "../core/documents.js";
import { db, serverNow } from "../core/firebase.js";
import { limitRate, requireAdmin } from "../core/guards.js";
import { userDoc } from "../core/players.js";
import { deny, docId, text, type Input } from "../core/input.js";
import type { NotificationPreferences, NotificationTopic } from "../shared/api.js";

const TOPICS: NotificationTopic[] = [
  "heart_full",
  "friend_score",
  "daily_reminder",
  "season_ending",
];
const FIRST_TOPICS: NotificationTopic[] = ["heart_full", "daily_reminder"];
/** 한 번에 보낼 수 있는 기기 수 */
const BATCH = 500;

const prefsDoc = (uid: string) => db.doc(`notificationPrefs/${uid}`);
const tokensOf = (uid: string) => db.collection("pushTokens").where("uid", "==", uid);
const topicsIn = (value: unknown) =>
  TOPICS.filter((topic) => Array.isArray(value) && value.includes(topic));

export async function getNotifications(uid: string): Promise<NotificationPreferences> {
  const saved = (await prefsDoc(uid).get()).data();
  if (!saved) return { enabled: true, topics: FIRST_TOPICS };
  return { enabled: saved.enabled !== false, topics: topicsIn(saved.topics) };
}

/** 고른 알림을 저장하고, 이 사람의 모든 기기에 바로 반영한다. */
export async function updateNotifications(uid: string, input: Input) {
  const next = { enabled: input.enabled !== false, topics: topicsIn(input.topics) };
  const tokens = await tokensOf(uid).get();
  const batch = db.batch();
  batch.set(prefsDoc(uid), { ...next, updatedAt: serverNow() });
  for (const { ref } of tokens.docs) batch.update(ref, { topics: next.enabled ? next.topics : [] });
  await batch.commit();
  return next;
}

export async function registerPushToken(uid: string, input: Input) {
  const token = text(input.token, 4096);
  if (token.length < 16) return deny("invalid-argument", "기기 정보가 올바르지 않아요.");
  await limitRate(uid, "push-token", 20, 60 * 60_000);
  // 계정을 지운 뒤 다른 기기에서 늦게 온 요청이 알림을 되살리지 않게 한다
  if (!(await userDoc(uid).get()).exists) return deny("not-found", "저장된 기록이 없어요.");
  const { enabled, topics } = await getNotifications(uid);
  // 같은 기기에서 다른 계정으로 들어오면 알림도 그 계정을 따라간다
  await db.doc(`pushTokens/${sha256(token)}`).set({
    uid,
    token,
    topics: enabled ? topics : [],
    updatedAt: serverNow(),
  });
  return { registered: true as const };
}

/**
 * 운영자가 알림을 보낸다. 이 알림을 켜 둔 모든 기기에 나눠 보내고, 없어진 기기는 지운다.
 * 도중에 멈추면 받은 campaignId를 넣어 다시 부른다. 보낸 곳 다음부터 이어 간다.
 */
export async function sendPushCampaign(uid: string, input: Input) {
  requireAdmin(uid);
  const topic = TOPICS.find((item) => item === input.topic);
  const title = text(input.title, 80);
  const body = text(input.body, 180);
  if (!topic || !title || !body)
    return deny("invalid-argument", "알림 종류, 제목, 본문이 모두 있어야 해요.");
  const dryRun = input.dryRun === true;
  const campaign = input.campaignId
    ? db.doc(`pushCampaigns/${docId(input.campaignId, "알림을")}`)
    : db.collection("pushCampaigns").doc();
  const before = (await campaign.get()).data();
  if (before?.done) return deny("failed-precondition", "이미 다 보낸 알림이에요.");
  if (!before)
    await campaign.set({ topic, title, body, dryRun, createdBy: uid, createdAt: serverNow() });
  let sent = Number(before?.sent ?? 0);
  let targeted = Number(before?.targeted ?? 0);
  let after = String(before?.after ?? "");
  for (;;) {
    let query = db
      .collection("pushTokens")
      .where("topics", "array-contains", topic)
      .orderBy(FieldPath.documentId())
      .limit(BATCH);
    if (after) query = query.startAfter(after);
    const { docs } = await query.get();
    if (!docs.length) break;
    targeted += docs.length;
    after = docs[docs.length - 1].id;
    if (!dryRun) {
      const { responses, successCount } = await getMessaging().sendEachForMulticast({
        tokens: docs.map((doc) => String(doc.data().token)),
        notification: { title, body },
        data: { topic },
      });
      sent += successCount;
      const gone = docs.filter(
        (_, i) => responses[i].error?.code === "messaging/registration-token-not-registered",
      );
      await deleteAll(gone.map(({ ref }) => ref));
    }
    await campaign.update({ targeted, sent, after });
    if (docs.length < BATCH) break;
  }
  await campaign.update({ targeted, sent, done: true });
  return { campaignId: campaign.id, targeted, sent, dryRun };
}
