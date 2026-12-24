import { useEffect, useState } from "react";
import {
  createGuild,
  getGuild,
  joinGuild,
  kickGuildMember,
  leaveGuild,
  type GuildState,
} from "@/lib/guild";
import type { PlayerProfile } from "@/lib/player";
import {
  blockUser,
  getFriendCode,
  getFriends,
  inviteFriend,
  removeFriend,
  reportPlayer,
  type FriendEntry,
} from "@/lib/social";
import { codeOnly, josa } from "./rules";

/** 친구 화면의 상태와 할 일. 화면이 열려 있는 동안에만 목록을 읽는다. */
export function useSocial(
  player: PlayerProfile | null,
  open: boolean,
  notify: (text: string) => void,
) {
  const [code, setCode] = useState("");
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [guild, setGuild] = useState<GuildState | null>(null);
  const [friendInput, setFriendInput] = useState("");
  const [guildName, setGuildName] = useState("");
  const [guildId, setGuildId] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!player) {
      setCode("");
      setFriends([]);
      setGuild(null);
      return;
    }
    if (!open) return;

    let cancelled = false;
    setLoading(true);
    void Promise.all([getFriendCode(player), getFriends(player), getGuild(player)])
      .then(([nextCode, nextFriends, nextGuild]) => {
        if (cancelled) return;
        setCode(nextCode);
        setFriends(nextFriends);
        setGuild(nextGuild);
      })
      .catch(() => {
        if (!cancelled) notify("친구 정보를 불러오지 못했어요.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, player, notify]);

  /** 한 번에 하나씩 하고, 끝나면 job이 돌려준 말로 알린다. */
  const run = async (job: (player: PlayerProfile) => Promise<string>, failed: string) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }
    setLoading(true);
    notify("");
    try {
      notify(await job(player));
    } catch (error) {
      notify(error instanceof Error ? error.message : failed);
    } finally {
      setLoading(false);
    }
  };
  const drop = (friendId: string) =>
    setFriends((items) => items.filter((item) => item.id !== friendId));

  return {
    code,
    friends,
    guild,
    friendInput,
    guildName,
    guildId,
    loading,
    setFriendInput: (value: string) => setFriendInput(codeOnly(value)),
    setGuildName,
    setGuildId: (value: string) => setGuildId(value.trim()),

    invite: () =>
      run(async (me) => {
        const friend = await inviteFriend(me, codeOnly(friendInput));
        setFriends(
          await getFriends(me).catch(() => [
            friend,
            ...friends.filter((item) => item.id !== friend.id),
          ]),
        );
        setFriendInput("");
        return `${friend.nickname}님을 친구로 추가했어요.`;
      }, "친구 추가에 실패했어요."),
    remove: (friendId: string) =>
      run(async (me) => {
        await removeFriend(me, friendId);
        drop(friendId);
        return "친구를 삭제했어요.";
      }, "친구 삭제에 실패했어요."),
    block: (friendId: string) =>
      run(async (me) => {
        await blockUser(me, friendId);
        drop(friendId);
        return "친구를 차단했어요.";
      }, "차단에 실패했어요."),
    report: (friendId: string) =>
      run(async (me) => {
        await reportPlayer(me, friendId, "cheat");
        return "신고를 접수했어요.";
      }, "신고에 실패했어요."),

    createGuild: () =>
      run(async (me) => {
        const next = await createGuild(me, guildName, "함께 보스를 공략해요.");
        setGuild(next);
        setGuildName("");
        setGuildId("");
        return `${josa(next.guild?.name ?? "길드", "을", "를")} 만들었어요.`;
      }, "길드를 만들지 못했어요."),
    joinGuild: () =>
      run(async (me) => {
        const next = await joinGuild(me, guildId);
        setGuild(next);
        setGuildId("");
        return `${next.guild?.name ?? "길드"}에 가입했어요.`;
      }, "길드 가입에 실패했어요."),
    leaveGuild: () =>
      run(async (me) => {
        setGuild(await leaveGuild(me));
        return "길드에서 나왔어요.";
      }, "길드에서 나가지 못했어요."),
    kick: (memberId: string) =>
      run(async (me) => {
        setGuild(await kickGuildMember(me, memberId));
        return "길드 멤버를 내보냈어요.";
      }, "멤버를 내보내지 못했어요."),
  };
}

export type Social = ReturnType<typeof useSocial>;
