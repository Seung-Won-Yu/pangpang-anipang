import { useEffect, useState } from "react";
import type { Friends, Guild } from "@shared/api";
import { call } from "@/lib/online";
import { FRIEND_CODE_LENGTH, codeOnly, josa } from "./rules";

const NO_FRIENDS: Friends = { code: "", friends: [], blocked: [] };

/** 친구와 길드. 온라인일 때 화면이 열려 있는 동안에만 읽는다. */
export function useSocial(open: boolean, notify: (text: string) => void) {
  const [{ code, friends, blocked }, setFriends] = useState(NO_FRIENDS);
  const [guild, setGuild] = useState<Guild | null>(null);
  const [friendInput, setFriendInput] = useState("");
  const [guildName, setGuildName] = useState("");
  const [guildId, setGuildId] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([call("getFriends", {}), call("getGuild", {})])
      .then(
        ([list, mine]) => {
          if (cancelled) return;
          setFriends(list);
          setGuild(mine.guild);
        },
        (error: Error) => !cancelled && notify(error.message),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, notify]);

  /** 한 번에 하나씩 하고, 끝나면 job이 돌려준 말로 알린다. */
  const run = async (job: () => Promise<string>) => {
    setLoading(true);
    try {
      notify(await job());
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return {
    code,
    friends,
    blocked,
    guild,
    friendInput,
    guildName,
    guildId,
    loading,
    setFriendInput: (value: string) => setFriendInput(codeOnly(value, FRIEND_CODE_LENGTH)),
    setGuildName,
    setGuildId: (value: string) => setGuildId(value.trim()),

    invite: () =>
      run(async () => {
        const next = await call("addFriend", { code: friendInput });
        setFriends(next);
        setFriendInput("");
        return `${next.added}님을 친구로 추가했어요.`;
      }),
    remove: (userId: string) =>
      run(async () => {
        setFriends(await call("removeFriend", { userId }));
        return "친구를 삭제했어요.";
      }),
    block: (userId: string) =>
      run(async () => {
        setFriends(await call("blockUser", { userId }));
        return "친구를 차단했어요.";
      }),
    unblock: (userId: string) =>
      run(async () => {
        setFriends(await call("unblockUser", { userId }));
        return "차단을 풀었어요.";
      }),
    report: (userId: string) =>
      run(async () => {
        await call("reportUser", { userId, reason: "cheat" });
        return "신고를 접수했어요.";
      }),

    createGuild: () =>
      run(async () => {
        const next = await call("createGuild", { name: guildName });
        setGuild(next.guild);
        setGuildName("");
        return `${josa(next.guild?.name ?? "길드", "을", "를")} 만들었어요.`;
      }),
    joinGuild: () =>
      run(async () => {
        const next = await call("joinGuild", { guildId });
        setGuild(next.guild);
        setGuildId("");
        return `${next.guild?.name ?? "길드"}에 가입했어요.`;
      }),
    leaveGuild: () =>
      run(async () => {
        setGuild((await call("leaveGuild", {})).guild);
        return "길드에서 나왔어요.";
      }),
    kick: (userId: string) =>
      run(async () => {
        setGuild((await call("kickGuildMember", { userId })).guild);
        return "길드 멤버를 내보냈어요.";
      }),
  };
}

export type Social = ReturnType<typeof useSocial>;
