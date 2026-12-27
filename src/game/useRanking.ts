import { useEffect, useState } from "react";
import type { LeaderboardAudience, LeaderboardEntry, LeaderboardScope } from "@shared/api";
import { readScores } from "@/lib/device";
import { call } from "@/lib/online";

/** 랭킹 창의 상태. 열 때와 범위를 바꿀 때 새로 읽는다. */
export function useRanking(online: boolean) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<LeaderboardScope>("weekly");
  const [audience, setAudience] = useState<LeaderboardAudience>("global");
  const [scores, setScores] = useState<LeaderboardEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    if (!open) return;
    if (!online) {
      setScores(readScores(scope));
      setStatus("ready");
      return;
    }
    let cancelled = false;
    setScores([]);
    setStatus("loading");
    void call("getLeaderboard", { scope, audience }).then(
      ({ entries }) => {
        if (cancelled) return;
        setScores(entries);
        setStatus("ready");
      },
      () => !cancelled && setStatus("failed"),
    );
    return () => {
      cancelled = true;
    };
  }, [open, online, scope, audience]);

  return {
    open,
    show: () => setOpen(true),
    close: () => setOpen(false),
    /** RankingModal에 그대로 넘기는 값 */
    modal: {
      scores,
      status,
      online,
      scope,
      onScopeChange: setScope,
      audience,
      onAudienceChange: setAudience,
      onClose: () => setOpen(false),
    },
  };
}
