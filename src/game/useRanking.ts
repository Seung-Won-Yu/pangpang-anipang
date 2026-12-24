import { useCallback, useEffect, useState } from "react";
import {
  fetchLeaderboard,
  type LeaderboardAudience,
  type LeaderboardEntry,
  type LeaderboardScope,
} from "@/lib/leaderboard";

/** 랭킹 창의 상태. 열 때와 대상을 바꿀 때 새로 읽는다. */
export function useRanking() {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<LeaderboardScope>("weekly");
  const [audience, setAudience] = useState<LeaderboardAudience>("global");
  const [loading, setLoading] = useState(false);
  const [boards, setBoards] = useState<Record<LeaderboardScope, LeaderboardEntry[]>>({
    today: [],
    weekly: [],
    all: [],
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [today, weekly, all] = await Promise.all([
        fetchLeaderboard("today", audience),
        fetchLeaderboard("weekly", audience),
        fetchLeaderboard("all", audience),
      ]);
      setBoards({ today, weekly, all });
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  return {
    open,
    show: () => setOpen(true),
    close: () => setOpen(false),
    refresh,
    /** 이번 주 1위 */
    leader: boards.weekly[0] ?? null,
    modal: {
      leaderboards: boards,
      scope,
      onScopeChange: setScope,
      audience,
      onAudienceChange: setAudience,
      loading,
      onClose: () => setOpen(false),
    },
  };
}
