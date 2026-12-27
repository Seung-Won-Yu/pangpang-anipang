import { useCallback, useEffect, useRef, useState } from "react";
import { NO_HEARTS, type Match, type MatchMode, type RunOutcome } from "@shared/matches";
import { needsStageHelp, stageStars } from "@shared/stages";
import type { RivalLevel } from "@shared/versus";
import { readPace, savePace } from "@/lib/device";
import { createSeededRandom } from "./engine";
import { rivalPace, runMarks, stageSetup } from "./goals";
import { type BoosterKey, clawOpen, pickMission, runPerk } from "./rules";
import { Rush, type RushResult } from "./rush";
import { unlockSound } from "./sound";
import { UNSAVED, type PlayerStore } from "./usePlayer";
import { loadPlay } from "./warmUp";

/** 하고 있는 한 판 */
export interface Run {
  rush: Rush;
  match: Match;
  /** 여러 번 놓친 스테이지라 캡슐 하나를 더 넣은 판 */
  help: boolean;
  /** 끝나면 함께 알릴 말 */
  note: string;
}

/** 끝난 판. 결과는 바로 보여 주고, 받은 것은 저장이 끝나면 채운다. */
export interface Finished {
  result: RushResult;
  previousBest: number;
  /** 도전한 월드 스테이지와 딴 별 */
  stage: { stage: number; stars: number; before: number } | null;
  saved: { outcome: RunOutcome; leveledUp: boolean; openedClaw: boolean } | null;
}

type Phase = "start" | "playing" | "ended";

const savedText = ({ score }: RushResult, match: Match, outcome: RunOutcome, online: boolean) => {
  if (score <= 0)
    return outcome.refunded
      ? "0점은 저장하지 않아요. 하트를 돌려드렸어요."
      : "0점은 저장하지 않아요.";
  if (match.stage) return "보상을 저장했어요";
  return online ? "주간 랭킹에 올렸어요" : "이 기기의 주간 랭킹에 저장했어요";
};

/** 판을 열고, 끝난 판을 저장하고, 그만두는 일. */
export function useRuns(store: PlayerStore, message: string, say: (text: string) => void) {
  const { player } = store;
  const [phase, setPhase] = useState<Phase>("start");
  /** 로비·게임·결과가 바뀐 횟수. 바뀔 때마다 막이 열린다. */
  const [scenes, setScenes] = useState(0);
  const enter = (next: Phase) => {
    setPhase(next);
    setScenes((count) => count + 1);
  };
  const [run, setRun] = useState<Run | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);

  /** 판을 연다. 열지 못하면 이유를 알리고 돌려준다. */
  const start = async (
    mode: MatchMode = "rush",
    stage: number | null = null,
    level?: RivalLevel,
  ) => {
    if (starting || saving) return;
    unlockSound();
    setStarting(true);
    try {
      // 판 화면을 못 받으면 하트를 쓰기 전에 그만둔다
      await loadPlay().catch(() => {
        throw new Error("판을 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.");
      });
      const opened = await store.startMatch({ mode, stage, level });
      const { match, forfeit } = opened;
      if (!match) {
        say(NO_HEARTS);
        return NO_HEARTS;
      }
      const { profile, records } = opened.player;
      const { mainCharacter, bestScore, totalPlays, inventory } = profile;
      const target = match.rival?.score ?? null;
      const help = Boolean(stage && needsStageHelp(records.misses, stage));
      const pace = target
        ? rivalPace(target, createSeededRandom(`${match.seed}:rival`))
        : stage
          ? null
          : readPace(bestScore);
      const rush = new Rush({
        random: createSeededRandom(match.seed),
        mission: pickMission(profile.level),
        // 세 번째 스테이지부터는 집게를 쓰는 기계가 나온다
        specialsUnlocked: clawOpen(profile) || (stage ?? 0) >= 3,
        // 바로 다시 할 때는 기다리는 시간을 줄인다
        counts: phase === "ended" ? 1 : 3,
        pace,
        duel: Boolean(target),
        marks: runMarks(bestScore, stage, target),
        onEnd: (result) => live.current.finish(result),
        ...stageSetup(stage, runPerk(mainCharacter, profile.characterLevels[mainCharacter]), help),
        // 처음 몇 판은 밀 곳을 일찍 알려 준다
        hintMs: totalPlays < 3 ? 3200 : undefined,
        owned: inventory,
        onSpend: (kind) => live.current.spend(kind),
      });
      run?.rush.destroy();
      setRun({
        rush,
        match,
        help,
        note: forfeit ? `지난 대전을 끝내지 않아 RP가 ${-forfeit.rpDelta} 줄었어요` : "",
      });
      setFinished(null);
      say("");
      enter("playing");
    } catch (error) {
      const { message: why } = error as Error;
      say(why);
      return why;
    } finally {
      setStarting(false);
    }
  };

  const finish = async (result: RushResult) => {
    if (!run || !player) return;
    const { match, note } = run;
    const { stage } = match;
    const { score, maxCombo, feverCount, missionDone, stats, trail } = result;
    const before = player.profile;
    // 판을 하는 동안 들어온 소식. 달이 바뀌며 넣어 준 보상 같은 것이다
    const news = message;
    // 결과 화면은 바로 보여 주고 저장은 뒤에서 한다. 저장이 잘못돼도 결과는 볼 수 있다
    enter("ended");
    setFinished({
      result,
      previousBest: before.bestScore,
      stage: stage
        ? {
            stage,
            stars: stageStars(stage, score),
            before: player.records.stages.stars[stage] ?? 0,
          }
        : null,
      saved: null,
    });
    setSaving(true);
    say(score > 0 ? "기록을 저장하고 있어요." : "");
    try {
      const {
        outcome,
        player: after,
        saved,
      } = await store.endMatch(match, {
        score,
        maxCombo,
        feverCount,
        missionDone,
        matchedCells: stats.matchedCells,
        specialTriggers: stats.specialTriggers,
        specialCreates: stats.specialCreates,
        haul: stats.haul,
      });
      const { profile } = after;
      setFinished(
        (last) =>
          last && {
            ...last,
            saved: {
              outcome,
              leveledUp: profile.level > before.level,
              openedClaw: !clawOpen(before) && clawOpen(profile),
            },
          },
      );
      if (!stage && score > before.bestScore) savePace(score, trail);
      say(saved ? note || news || savedText(result, match, outcome, store.online) : UNSAVED);
    } catch (error) {
      say((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  /** 가진 도움 아이템을 썼다. 판을 그만두거나 새로고침해도 되돌아오지 않게 바로 저장한다. */
  const spend = (item: BoosterKey) => void store.act("useItem", { item }).catch(() => {});

  // 엔진이 부르는 순간의 최신 상태로 저장한다
  const live = useRef<{ finish(result: RushResult): void; spend(item: BoosterKey): void }>({
    finish() {},
    spend() {},
  });
  useEffect(() => {
    live.current = { finish: (result) => void finish(result), spend };
  });

  const leave = () => {
    run?.rush.destroy();
    setRun(null);
    setFinished(null);
    say("");
    enter("start");
  };

  /** 도중에 나간다. 월드 판은 놓친 것으로, 대전은 진 것으로 친다. */
  const quit = async () => {
    leave();
    if (!run) return;
    try {
      const { versus } = (await store.endMatch(run.match, null)).outcome;
      if (versus) say(`대전을 그만둬서 RP가 ${-versus.rpDelta} 줄었어요`);
    } catch {
      // 서버는 끝내지 않은 판을 다음 판을 열 때 정리한다
    }
  };

  /** 멈춰 있으면 이어 하고, 아니면 멈춘다. */
  const togglePause = useCallback(() => {
    if (run?.rush.hud.paused) run.rush.resume();
    else run?.rush.pause();
  }, [run]);

  return {
    phase,
    scenes,
    run,
    finished,
    starting,
    saving,
    start,
    leave,
    quit,
    togglePause,
  };
}
