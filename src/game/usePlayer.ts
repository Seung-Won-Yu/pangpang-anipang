import { useCallback, useEffect, useRef, useState } from "react";
import type { Api, ApiName, ActRequest } from "@shared/api";
import {
  finishMatch,
  openMatch,
  quitMatch,
  type Match,
  type MatchMode,
  type RunReport,
} from "@shared/matches";
import {
  runAction,
  type ActionName,
  type ActionResult,
  type Actions,
  type Player,
} from "@shared/records";
import type { RivalLevel } from "@shared/versus";
import {
  addScore,
  createId,
  dropUnsent,
  exportPlayer,
  keepUnsent,
  loadPlayer,
  readUnsent,
  removePlayer,
  savePlayer,
  watchPlayer,
} from "@/lib/device";
import { isFirebaseConfigured, isOnline } from "@/lib/firebaseConfig";
import {
  call,
  linkAccount,
  Refused,
  signIn,
  signOut,
  track,
  type SocialProvider,
} from "@/lib/online";
import { needsHeart } from "./rules";
import { wear } from "./wardrobe";

export const UNSAVED = "저장하지 못했어요. 브라우저의 저장 공간을 확인해 주세요.";
const LATER = "연결이 끊겨 기록을 아직 올리지 못했어요. 다음에 들어오면 올릴게요.";
const NOT_READY = "기록을 불러오고 있어요.";

/**
 * 내 기록과 그것을 바꾸는 모든 일. 규칙은 서버와 같은 함수를 쓴다.
 * 기기 기록은 그 자리에서 셈해 저장하고, 서버 기록은 부탁한 순서대로 하나씩 보낸다.
 */
export function usePlayer(day: string, tell: (text: string) => void) {
  const [first] = useState(() => {
    const loaded = isFirebaseConfigured ? null : loadPlayer();
    if (loaded) wear(loaded.player.records.dolls);
    return loaded;
  });
  const [player, setPlayer] = useState<Player | null>(first?.player ?? null);
  const latest = useRef(player);

  const show = useCallback((next: Player) => {
    latest.current = next;
    wear(next.records.dolls);
    setPlayer(next);
  }, []);
  /** 화면에 보이고, 기기 기록이면 저장한다. 저장하지 못해도 이번 방문에는 이어 간다. */
  const settle = useCallback(
    (next: Player) => {
      show(next);
      return isOnline(next.profile) || savePlayer(next);
    },
    [show],
  );
  const ready = () => {
    if (!latest.current) throw new Error(NOT_READY);
    return latest.current;
  };

  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send = useCallback(<Name extends ApiName>(name: Name, data: Api[Name][0]) => {
    const job = queue.current.then(() => call(name, data));
    queue.current = job.catch(() => {});
    return job;
  }, []);

  /**
   * 판을 끝낸다. 서버에 닿지 못하면 기기에 두고 다음에 먼저 보낸다.
   * 그러지 않으면 이긴 대전이 도중에 나간 것이 되어 진다.
   */
  const sendRun = useCallback(
    async (run: Api["finishMatch"][0]) => {
      keepUnsent(run);
      try {
        const result = await send("finishMatch", run);
        dropUnsent();
        return result;
      } catch (error) {
        if (!(error instanceof Refused)) throw new Error(LATER);
        dropUnsent();
        throw error;
      }
    },
    [send],
  );
  /** 지난번에 보내지 못한 판이 있으면 보낸다. 서버가 안 받는 판이면 버리고 넘어간다. */
  const sendLeft = useCallback(async () => {
    const left = readUnsent();
    if (!left) return null;
    return sendRun(left).catch((error: unknown) => {
      if (error instanceof Refused) return null;
      throw error;
    });
  }, [sendRun]);
  /** 답을 받지 못한 판 시작. 같은 판을 다시 부탁하면 하트를 또 쓰지 않는다. */
  const asked = useRef({ what: "", request: "" });

  const told = useRef(tell);
  useEffect(() => {
    told.current = tell;
  });
  const greet = useCallback((seasonPaid?: boolean) => {
    if (seasonPaid) told.current("지난 시즌에 안 받은 보상을 넣어 뒀어요");
  }, []);

  const open = useCallback(async () => {
    const device = loadPlayer();
    if (isFirebaseConfigured) {
      try {
        const entered = await signIn(device.player.profile.nickname);
        const sent = await sendLeft().catch(() => null);
        show((sent ?? entered).player);
        greet(entered.seasonPaid);
        track("session_start");
        return;
      } catch {
        // 서버에 닿지 못한 방문은 기기 기록으로 한다
      }
    }
    settle(device.player);
    greet(device.seasonPaid);
  }, [greet, sendLeft, settle, show]);

  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!first) void open();
    else {
      savePlayer(first.player);
      greet(first.seasonPaid);
    }
  }, [first, greet, open]);

  // 다른 탭에서 받은 별과 기록을 이 탭의 옛 기록으로 덮어쓰지 않게 바로 따라간다
  useEffect(
    () =>
      watchPlayer((next) => {
        if (latest.current && !isOnline(latest.current.profile)) show(next);
      }),
    [show],
  );

  const act = useCallback(
    async <Name extends ActionName>(
      name: Name,
      input: Actions[Name],
    ): Promise<ActionResult & { saved: boolean }> => {
      const now = ready();
      const result = isOnline(now.profile)
        ? await send("act", { name, input } as ActRequest)
        : runAction(now, name, input);
      const saved = settle(result.player);
      greet(result.seasonPaid);
      return { ...result, saved };
    },
    [greet, send, settle],
  );

  // 화면을 켜 둔 채 날이 바뀌면 미션과 시즌을 새로 연다
  const seenDay = useRef(day);
  useEffect(() => {
    if (seenDay.current === day) return;
    seenDay.current = day;
    if (latest.current) void act("refresh", {}).catch(() => {});
  }, [act, day]);

  /** 하트를 쓰고 판을 연다. 하트가 없으면 match가 null이다. */
  const startMatch = async (ask: {
    mode: MatchMode;
    stage: number | null;
    level?: RivalLevel;
  }): Promise<Api["startMatch"][1]> => {
    const now = ready();
    if (isOnline(now.profile)) {
      await sendLeft();
      const what = JSON.stringify(ask);
      if (asked.current.what !== what) asked.current = { what, request: createId() };
      const result = await send("startMatch", { ...ask, request: asked.current.request });
      asked.current = { what: "", request: "" };
      show(result.player);
      return result;
    }
    const id = createId();
    const result = openMatch(now, ask, {
      id,
      seed: id,
      random: Math.random(),
      paid: needsHeart(ask.mode, false),
    });
    settle(result.player);
    return { ...result, forfeit: null };
  };

  /** 끝난 판을 셈해 저장한다. run이 없으면 도중에 나간 판이다. */
  const endMatch = async (match: Match, run: RunReport | null) => {
    const now = ready();
    if (isOnline(now.profile)) {
      const result = await sendRun({ matchId: match.id, run });
      show(result.player);
      return { ...result, saved: true };
    }
    const result = run ? finishMatch(now, match, run) : quitMatch(now, match);
    let saved = settle(result.player);
    // 월드 기계는 규칙이 달라 점수가 더 나오므로 랭킹에 넣지 않는다
    if (run && run.score > 0 && !match.stage) {
      const { nickname } = result.player.profile;
      saved = addScore({ nickname, score: run.score, maxCombo: run.maxCombo }) && saved;
    }
    return { ...result, saved };
  };

  return {
    player,
    online: isOnline(player?.profile),
    act,
    startMatch,
    endMatch,
    link: async (provider: SocialProvider) => show((await linkAccount(provider)).player),
    restore: async (code: string) => show((await send("restorePlayer", { code })).player),
    exportData: async (): Promise<object> => {
      const now = ready();
      return isOnline(now.profile) ? call("exportPlayer", {}) : exportPlayer(now);
    },
    remove: async () => {
      const now = ready();
      if (isOnline(now.profile)) {
        await send("deletePlayer", {});
        await signOut();
      } else removePlayer(now);
      latest.current = null;
      setPlayer(null);
      await open();
    },
  };
}

export type PlayerStore = ReturnType<typeof usePlayer>;
