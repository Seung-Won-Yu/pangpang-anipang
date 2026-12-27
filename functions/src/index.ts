import { logger } from "firebase-functions";
import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { adCallback as readAdCallback } from "./commerce/ads.js";
import * as purchases from "./commerce/purchases.js";
import { requireAdmin, requireUid } from "./core/guards.js";
import { env, type Input } from "./core/input.js";
import * as events from "./ops/events.js";
import * as notifications from "./ops/notifications.js";
import * as weekly from "./ops/weekly.js";
import * as matches from "./play/matches.js";
import * as scores from "./play/scores.js";
import * as account from "./player/account.js";
import { REGION, type Api, type ApiName } from "./shared/api.js";
import * as friends from "./social/friends.js";
import * as guild from "./social/guild.js";

// 누가 함수를 마구 불러도 요금이 끝없이 늘지 않게 동시에 도는 수를 묶는다
setGlobalOptions({ region: REGION, maxInstances: 20 });

type Job<Name extends ApiName> = (uid: string, input: Input) => Promise<Api[Name][1]>;

/**
 * 로그인한 사람만 부르는 함수. 거절한 이유는 그대로 돌려주고,
 * 예상하지 못한 오류는 서버 기록에만 남기고 속사정을 내보내지 않는다.
 */
const guarded = (
  name: string,
  job: (uid: string, input: Input) => Promise<unknown>,
  timeoutSeconds = 60,
) =>
  onCall(
    { enforceAppCheck: env("ENFORCE_APP_CHECK") === "true", timeoutSeconds },
    async (request) => {
      const uid = requireUid(request.auth?.uid);
      try {
        return await job(uid, (request.data ?? {}) as Input);
      } catch (error) {
        if (error instanceof HttpsError) throw error;
        logger.error(`${name} 실패`, { uid, error });
        throw new HttpsError("internal", "잠시 뒤에 다시 해 주세요.");
      }
    },
  );
const call = <Name extends ApiName>(name: Name, job: Job<Name>) => guarded(name, job);

/* 내 기록과 판 */
export const signIn = call("signIn", account.signIn);
export const act = call("act", matches.act);
export const startMatch = call("startMatch", matches.startMatch);
export const finishMatch = call("finishMatch", matches.finish);
export const getLeaderboard = call("getLeaderboard", scores.getLeaderboard);

/* 계정 */
export const syncProviders = call("syncProviders", account.syncProviders);
export const createRestoreCode = call("createRestoreCode", account.createRestoreCode);
export const restorePlayer = call("restorePlayer", account.restorePlayer);
export const exportPlayer = call("exportPlayer", account.exportPlayer);
export const deletePlayer = call("deletePlayer", account.deletePlayer);

/* 친구와 길드 */
export const getFriends = call("getFriends", friends.getFriends);
export const addFriend = call("addFriend", friends.addFriend);
export const removeFriend = call("removeFriend", friends.removeFriend);
export const blockUser = call("blockUser", friends.blockUser);
export const unblockUser = call("unblockUser", friends.unblockUser);
export const reportUser = call("reportUser", friends.reportUser);
export const getGuild = call("getGuild", guild.getGuild);
export const createGuild = call("createGuild", guild.createGuild);
export const joinGuild = call("joinGuild", guild.joinGuild);
export const leaveGuild = call("leaveGuild", guild.leaveGuild);
export const kickGuildMember = call("kickGuildMember", guild.kickGuildMember);

/* 결제, 알림, 쓰임새 기록 */
export const verifyPurchase = call("verifyPurchase", purchases.verifyPurchase);
export const getNotifications = call("getNotifications", notifications.getNotifications);
export const updateNotifications = call("updateNotifications", notifications.updateNotifications);
export const registerPushToken = call("registerPushToken", notifications.registerPushToken);
export const logEvent = call("logEvent", events.logEvent);

/** 광고사가 부르는 주소. `/admob`, `/unity` */
export const adCallback = onRequest(async (request, response) => {
  try {
    response.status(200).send(await readAdCallback(request));
  } catch (error) {
    const known = error instanceof HttpsError;
    if (known) logger.warn("광고 보상을 거절함", { path: request.path, reason: error.message });
    else logger.error("광고 보상 실패", { path: request.path, error });
    response.status(known ? error.httpErrorCode.status : 500).send("ERROR");
  }
});

/* 운영 */
/** 모든 사람을 훑는 일은 오래 걸린다 */
const LONG_JOB = 540;
export const sendPushCampaign = guarded(
  "sendPushCampaign",
  notifications.sendPushCampaign,
  LONG_JOB,
);
/** 주간 정산이 실패했을 때 손으로 다시 돌린다 */
export const settleWeek = guarded(
  "settleWeek",
  async (uid, { week }) => {
    requireAdmin(uid);
    return weekly.settleWeek(typeof week === "string" ? week : undefined);
  },
  LONG_JOB,
);
/** 월요일 새벽에 지난주 순위 보상을 준다 */
export const settleWeekOnMonday = onSchedule(
  { schedule: "10 0 * * 1", timeZone: "Asia/Seoul", timeoutSeconds: LONG_JOB, retryCount: 3 },
  async () => {
    logger.info("주간 순위 정산", await weekly.settleWeek());
  },
);
