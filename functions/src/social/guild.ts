import type { DocumentData, Transaction } from "firebase-admin/firestore";
import { randomCode } from "../core/crypto.js";
import { db, serverNow } from "../core/firebase.js";
import { denyIfBlocked, limitRate, requireGoodStanding } from "../core/guards.js";
import { deny, docId, text, type Input } from "../core/input.js";
import { updatePlayer, userDoc } from "../core/players.js";
import type { Guild } from "../shared/api.js";
import { getWeekKey } from "../shared/calendar.js";
import { clampInt, type CharacterId, type PlayerProfile } from "../shared/player.js";

const MAX_MEMBERS = 30;
const BOSS_HP = 500_000;
const BOSS_HP_PER_LEVEL = 50_000;

/** 길드 하나는 문서 하나다. 서른 명까지라 멤버도 그 안에 둔다. */
interface GuildDoc {
  name: string;
  ownerId: string;
  level: number;
  weekKey: string;
  bossHp: number;
  members: Record<
    string,
    { nickname: string; animal: CharacterId; weekly: number; joinedAtMs: number }
  >;
}

const guildDoc = (id: string) => db.doc(`guilds/${id}`);
const bossHpMax = (level: number) => BOSS_HP + (level - 1) * BOSS_HP_PER_LEVEL;

/** 저장된 길드를 읽는다. 주가 바뀌었으면 기여를 비우고 새 보스를 세운다. 쓰러뜨린 주에는 레벨이 오른다. */
function readGuild(data: DocumentData): GuildDoc {
  const guild = data as GuildDoc;
  const week = getWeekKey();
  if (guild.weekKey === week) return guild;
  const level = guild.level + Number(guild.bossHp <= 0);
  return {
    ...guild,
    level,
    weekKey: week,
    bossHp: bossHpMax(level),
    members: Object.fromEntries(
      Object.entries(guild.members).map(([id, member]) => [id, { ...member, weekly: 0 }]),
    ),
  };
}

const asMember = ({ nickname, mainCharacter }: PlayerProfile) => ({
  nickname,
  animal: mainCharacter,
  weekly: 0,
  joinedAtMs: Date.now(),
});

function show(id: string, guild: GuildDoc, uid: string): Guild {
  const members = Object.entries(guild.members)
    .map(([memberId, { nickname, animal, weekly }]) => ({
      id: memberId,
      nickname,
      animal,
      weekly,
      leader: memberId === guild.ownerId,
    }))
    .sort((a, b) => b.weekly - a.weekly);
  return {
    id,
    name: guild.name,
    level: guild.level,
    leading: guild.ownerId === uid,
    weeklyScore: members.reduce((sum, { weekly }) => sum + weekly, 0),
    boss: { hp: guild.bossHp, hpMax: bossHpMax(guild.level) },
    members,
  };
}

export async function getGuild(uid: string) {
  await requireGoodStanding(uid);
  const id = (await userDoc(uid).get()).data()?.guildId;
  const data = typeof id === "string" ? (await guildDoc(id).get()).data() : null;
  return { guild: data?.members?.[uid] ? show(id, readGuild(data), uid) : null };
}

export async function createGuild(uid: string, input: Input) {
  const name = text(input.name, 16);
  if (name.length < 2) return deny("invalid-argument", "길드 이름은 두 글자부터예요.");
  await limitRate(uid, "guild-create", 5, 24 * 60 * 60_000);
  const id = `g_${randomCode(10)}`;
  return updatePlayer(uid, (saved, tx) => {
    if (saved.guildId) return deny("failed-precondition", "이미 들어간 길드가 있어요.");
    const guild: GuildDoc = {
      name,
      ownerId: uid,
      level: 1,
      weekKey: getWeekKey(),
      bossHp: bossHpMax(1),
      members: { [uid]: asMember(saved.player.profile) },
    };
    tx.create(guildDoc(id), { ...guild, createdAt: serverNow() });
    return [{ ...saved, guildId: id }, { guild: show(id, guild, uid) }];
  });
}

export async function joinGuild(uid: string, input: Input) {
  const id = docId(input.guildId, "길드를");
  await limitRate(uid, "guild-join", 20, 60 * 60_000);
  const owner = (await guildDoc(id).get()).data()?.ownerId;
  if (typeof owner !== "string") return deny("not-found", "길드를 찾지 못했어요.");
  if (owner !== uid) await denyIfBlocked(uid, owner);
  return updatePlayer(uid, async (saved, tx) => {
    if (saved.guildId) return deny("failed-precondition", "이미 들어간 길드가 있어요.");
    const data = (await tx.get(guildDoc(id))).data();
    if (!data) return deny("not-found", "길드를 찾지 못했어요.");
    const guild = readGuild(data);
    if (Object.keys(guild.members).length >= MAX_MEMBERS)
      return deny("failed-precondition", "길드가 가득 찼어요.");
    guild.members = { ...guild.members, [uid]: asMember(saved.player.profile) };
    tx.set(guildDoc(id), guild);
    return [{ ...saved, guildId: id }, { guild: show(id, guild, uid) }];
  });
}

/** 길드에서 뺀다. 길드장이 나가면 가장 오래된 멤버가 잇고, 아무도 없으면 길드를 없앤다. */
export function dropMember(tx: Transaction, id: string, data: DocumentData, uid: string) {
  const guild = readGuild(data);
  const members = { ...guild.members };
  delete members[uid];
  const [heir] = Object.entries(members).sort(([, a], [, b]) => a.joinedAtMs - b.joinedAtMs);
  if (!heir) {
    tx.delete(guildDoc(id));
    return null;
  }
  const next = { ...guild, members, ownerId: guild.ownerId === uid ? heir[0] : guild.ownerId };
  tx.set(guildDoc(id), next);
  return next;
}

export async function leaveGuild(uid: string) {
  return updatePlayer(uid, async (saved, tx) => {
    const { guildId } = saved;
    const data = guildId ? (await tx.get(guildDoc(guildId))).data() : null;
    if (guildId && data) dropMember(tx, guildId, data, uid);
    return [{ ...saved, guildId: null }, { guild: null }];
  });
}

export async function kickGuildMember(uid: string, input: Input) {
  const target = docId(input.userId, "멤버를");
  if (target === uid) return deny("failed-precondition", "나는 내보낼 수 없어요.");
  return db.runTransaction(async (tx) => {
    const [me, them] = await tx.getAll(userDoc(uid), userDoc(target));
    const id = me.data()?.guildId;
    const data = typeof id === "string" ? (await tx.get(guildDoc(id))).data() : null;
    if (data?.ownerId !== uid || !data.members?.[target])
      return deny("permission-denied", "길드장만 멤버를 내보낼 수 있어요.");
    const next = dropMember(tx, id, data, target)!;
    if (them.data()?.guildId === id) tx.update(them.ref, { guildId: null });
    return { guild: show(id, next, uid) };
  });
}

/** 끝난 판의 점수로 이번 주 보스를 친다. 읽기는 여기서 모두 끝낸다. */
export async function readyGuildHit(tx: Transaction, id: string, uid: string) {
  const data = (await tx.get(guildDoc(id))).data();
  if (!data?.members?.[uid]) return null;
  const guild = readGuild(data);
  return ({ nickname, mainCharacter }: PlayerProfile, score: number) => {
    const damage = Math.max(1, Math.floor(clampInt(score) / 100));
    const me = guild.members[uid];
    tx.set(guildDoc(id), {
      ...guild,
      bossHp: Math.max(0, guild.bossHp - damage),
      members: {
        ...guild.members,
        [uid]: { ...me, nickname, animal: mainCharacter, weekly: me.weekly + damage },
      },
    });
  };
}
