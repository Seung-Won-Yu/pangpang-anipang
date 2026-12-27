import type { CharacterId, PlayerProfile } from "./player.js";
import type { Match, MatchMode, RunOutcome, RunReport } from "./matches.js";
import type { ActionName, ActionResult, Actions, Player } from "./records.js";
import type { RivalLevel, VersusResult } from "./versus.js";

/** 서버 함수가 도는 곳. 화면과 서버가 같아야 서로 찾는다. */
export const REGION = "asia-northeast3";

export interface LeaderboardEntry {
  nickname: string;
  score: number;
  maxCombo: number;
  /** 내 줄인지 */
  mine: boolean;
}
export type LeaderboardScope = "today" | "weekly" | "all";
export type LeaderboardAudience = "global" | "friends";

export interface FriendEntry {
  id: string;
  nickname: string;
  animal: CharacterId;
  bestScore: number;
  /** 5분 안에 들어왔는지 */
  online: boolean;
}
export interface Friends {
  /** 친구에게 알려 주는 내 코드 */
  code: string;
  friends: FriendEntry[];
  blocked: { id: string; nickname: string }[];
}

export interface GuildMember {
  id: string;
  nickname: string;
  animal: CharacterId;
  leader: boolean;
  /** 이번 주에 보스에게 준 피해 */
  weekly: number;
}
export interface Guild {
  id: string;
  name: string;
  level: number;
  /** 내가 길드장인지 */
  leading: boolean;
  weeklyScore: number;
  boss: { hp: number; hpMax: number };
  members: GuildMember[];
}

export type NotificationTopic = "heart_full" | "friend_score" | "daily_reminder" | "season_ending";
export interface NotificationPreferences {
  enabled: boolean;
  topics: NotificationTopic[];
}

type None = Record<string, never>;
export type ActRequest = { [N in ActionName]: { name: N; input: Actions[N] } }[ActionName];

/** 화면이 부르는 서버 함수와 주고받는 값. [보내는 값, 받는 값] */
export interface Api {
  /** 처음 들어올 때. 기록이 없으면 만든다 */
  signIn: [{ nickname: string }, { player: Player; seasonPaid: boolean }];
  /** 내 기록을 바꾸는 단추 하나 */
  act: [ActRequest, ActionResult];
  startMatch: [
    { mode: MatchMode; stage: number | null; level?: RivalLevel; request: string },
    /** forfeit: 끝내지 않고 나간 지난 대전을 진 것으로 셈한 결과 */
    { player: Player; match: Match | null; forfeit: VersusResult | null },
  ];
  /** run이 null이면 도중에 나간 판 */
  finishMatch: [
    { matchId: string; run: RunReport | null },
    { player: Player; outcome: RunOutcome },
  ];
  getLeaderboard: [
    { scope: LeaderboardScope; audience: LeaderboardAudience },
    { entries: LeaderboardEntry[] },
  ];

  /** 소셜 로그인을 이은 뒤 이어진 계정을 기록에 남긴다 */
  syncProviders: [None, { player: Player }];
  createRestoreCode: [None, { code: string; expiresAtMs: number }];
  restorePlayer: [{ code: string }, { player: Player }];
  exportPlayer: [None, { exportedAt: string; uid: string; profile: PlayerProfile }];
  deletePlayer: [None, { deleted: true }];

  getFriends: [None, Friends];
  addFriend: [{ code: string }, Friends & { added: string }];
  removeFriend: [{ userId: string }, Friends];
  blockUser: [{ userId: string }, Friends];
  unblockUser: [{ userId: string }, Friends];
  reportUser: [{ userId: string; reason: string }, { reported: true }];

  getGuild: [None, { guild: Guild | null }];
  createGuild: [{ name: string }, { guild: Guild | null }];
  joinGuild: [{ guildId: string }, { guild: Guild | null }];
  leaveGuild: [None, { guild: null }];
  kickGuildMember: [{ userId: string }, { guild: Guild | null }];

  verifyPurchase: [
    { platform: "google" | "apple"; productId: string; token: string },
    { player: Player },
  ];

  getNotifications: [None, NotificationPreferences];
  updateNotifications: [NotificationPreferences, NotificationPreferences];
  registerPushToken: [{ token: string }, { registered: true }];
  logEvent: [{ name: string; data: Record<string, unknown> }, { logged: true }];
}
export type ApiName = keyof Api;
