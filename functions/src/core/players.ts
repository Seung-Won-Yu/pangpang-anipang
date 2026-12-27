import type { Transaction } from "firebase-admin/firestore";
import type { Match, RunOutcome } from "../shared/matches.js";
import { normalizeProfile } from "../shared/player.js";
import { readRecords, type Player } from "../shared/records.js";
import { db, serverNow } from "./firebase.js";
import { banDoc, denyIfBanned } from "./guards.js";
import { deny } from "./input.js";

export const userDoc = (uid: string) => db.doc(`users/${uid}`);

/** 한 사람의 문서. 프로필은 맨 위에 펼쳐 두고 나머지를 그 옆에 둔다. */
export interface SavedPlayer {
  player: Player;
  /** 시작하고 아직 끝내지 않은 판 */
  open: Match | null;
  /** 마지막으로 끝낸 판. 응답을 못 받고 다시 보내도 두 번 셈하지 않는다 */
  last: { id: string; outcome: RunOutcome } | null;
  guildId: string | null;
}

export function readPlayer(
  uid: string,
  data: FirebaseFirestore.DocumentData,
  nickname = "",
): SavedPlayer {
  const profile = normalizeProfile(uid, data, nickname, "firebase");
  return {
    player: { profile, records: readRecords(data.records ?? {}, profile) },
    open: data.open ?? null,
    last: data.last ?? null,
    guildId: typeof data.guildId === "string" ? data.guildId : null,
  };
}

export const playerData = ({ player: { profile, records }, ...rest }: SavedPlayer) => ({
  ...profile,
  records,
  ...rest,
  updatedAt: serverNow(),
});

/**
 * 한 사람의 기록을 읽고, 바꾸고, 저장한다. 제재와 동시에 온 요청은 여기서 막는다.
 * change가 다른 문서를 읽어야 하면 쓰기 전에 tx로 읽는다.
 */
export function updatePlayer<Result>(
  uid: string,
  change: (
    saved: SavedPlayer,
    tx: Transaction,
  ) => Promise<[SavedPlayer, Result]> | [SavedPlayer, Result],
  { create }: { create?: { nickname: string } } = {},
): Promise<Result> {
  return db.runTransaction(async (tx) => {
    const [user, ban] = await tx.getAll(userDoc(uid), banDoc(uid));
    denyIfBanned(ban.data());
    if (!user.exists && !create) deny("failed-precondition", "기록을 먼저 불러와 주세요.");
    const saved = readPlayer(uid, user.data() ?? {}, create?.nickname);
    const [next, result] = await change(saved, tx);
    const data = { ...playerData(next), ...(user.exists ? {} : { createdAt: serverNow() }) };
    // 칸마다 통째로 바꾼다. merge는 지운 값(비운 연습 횟수 같은 것)을 되살린다
    tx.set(user.ref, data, { mergeFields: Object.keys(data) });
    return result;
  });
}
