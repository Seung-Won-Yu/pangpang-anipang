import { isFirebaseConfigured, isOnline } from "@/lib/firebaseConfig";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTodayKey } from "@/lib/calendar";
import { canClaimDoll } from "@/lib/dolls";
import { sanitizeNickname } from "@/lib/leaderboard";
import { openCharacters } from "@/lib/liveOps/characters";
import { pickDailyMission } from "@/lib/liveOps/missions";
import { needsStageHelp, recordStageTry } from "@/lib/liveOps/stages";
import {
  createSeededRandom,
  startMatch,
  type MatchMode,
  type ReplayMove,
  type MatchStartResult,
} from "@/lib/matchSession";
import {
  buildPlayerStats,
  claimHeartTimer,
  ensurePlayer,
  getNextHeartAt,
  getPlayerStats,
  MAX_HEARTS,
  persistPlayerProfile,
  recoverHearts,
  refundHeart,
  savePlayerNickname,
  spendHeart,
  takeInventoryItem,
  watchLocalPlayer,
  type PlayerProfile,
  type PlayerStats,
} from "@/lib/player";
import { logTelemetryEvent } from "@/lib/telemetry";
import {
  finishVersus,
  localRivals,
  queueVersus,
  type RivalLevel,
  type VersusFinishResult,
  type VersusQueueResult,
} from "@/lib/versus";
import emptyClaw from "@/assets/claw/empty.webp";
import { TILE_SIZES, tileImg } from "./art";
import { FRAME_SET, FRAME_SIZES } from "./Board";
import { Drapes } from "./Drapes";
import { ANIMALS, type Animal } from "./engine";
import { STAGE_COUNT, rivalPace, runMarks, stageSetup, stageStars } from "./goals";
import { LobbyHome } from "./LobbyHome";
import { PlayScreen } from "./PlayScreen";
import { PrizePop, type Prize } from "./Prize";
import { ResultScreen, type StageResult } from "./ResultScreen";
import {
  BEST_KEY,
  type BoosterKey,
  type LobbyRoute,
  NICKNAME_KEY,
  ONBOARDING_KEY,
  type ProgressProfile,
  type RewardSummary,
  createRunId,
  clawOpen,
  formatHeartWait,
  formatNumber,
  hasProfileProgress,
  levelProgressPercent,
  liveStreak,
  loadPace,
  loadProgress,
  needsHeart,
  normalizeProgress,
  onboardingSteps,
  pickMission,
  progressFromPlayer,
  resolveRunReward,
  runPerk,
  savePace,
  saveProgress,
} from "./rules";
import { Rush, type RushResult } from "./rush";
import { saveRun, type Run } from "./saveRun";
import { Scene } from "./Scene";
import { sfx, unlockSound } from "./sound";
import { TabBar } from "./TabBar";
import { tabSide } from "./tabs";
import { useAccount } from "./useAccount";
import { useBack } from "./useBack";
import { useRanking } from "./useRanking";
import { useRewards } from "./useRewards";
import { useSocial } from "./useSocial";
import { doll } from "./wardrobe";

const loadPanels = () => import("./panels");
const LobbyMetaScreen = lazy(() => loadPanels().then((m) => ({ default: m.LobbyMetaScreen })));
const loadSheets = () => import("./sheets");
const RankingModal = lazy(() => loadSheets().then((m) => ({ default: m.RankingModal })));
const AccountModal = lazy(() => loadSheets().then((m) => ({ default: m.AccountModal })));
const OnboardingModal = lazy(() => loadSheets().then((m) => ({ default: m.OnboardingModal })));

type Phase = "start" | "playing" | "ended";

const HEARTS_SHORT = "하트가 부족해요. 채워지면 다시 할 수 있어요.";

/** 끝난 판의 결과 화면 정보. */
interface Finished {
  result: RushResult;
  previousBest: number;
  reward: RewardSummary;
  stage: StageResult | null;
  /** 이 판으로 새로 만난 동물 */
  opened: Animal[];
  /** 이 판으로 모으기 선물을 받을 수 있게 된 동물 */
  gathered: Animal[];
}

/** 첫 화면을 띄운 뒤 한가할 때 보드 그림과 메뉴 화면을 받아 둔다. */
function warmUp(buddy: Animal) {
  // 못 받아도 게임은 되고, 화면을 열 때 다시 받는다
  void Promise.allSettled([loadPanels(), loadSheets()]);
  new Image().src = doll("body", buddy);
  const frame = new Image();
  frame.sizes = FRAME_SIZES;
  frame.srcset = FRAME_SET;
  new Image().src = emptyClaw;
  for (const animal of ANIMALS) {
    new Image().src = doll("claw", animal);
    const image = new Image();
    image.sizes = TILE_SIZES;
    image.srcset = tileImg[animal].srcSet;
  }
}

export default function Game() {
  const [phase, setPhase] = useState<Phase>("start");
  /** 로비·게임·결과가 바뀐 횟수. 바뀔 때마다 막이 열린다. */
  const [scenes, setScenes] = useState(0);
  const enter = (next: Phase) => {
    setPhase(next);
    setScenes((count) => count + 1);
  };
  const [run, setRun] = useState<Run | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [best, setBest] = useState(() => Math.round(Number(localStorage.getItem(BEST_KEY)) || 0));
  const [progress, setProgress] = useState<ProgressProfile>(loadProgress);
  const [nickname, setNickname] = useState("");
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [playerLoading, setPlayerLoading] = useState(true);
  const [heartMessage, setHeartMessage] = useState("");
  const [heartTick, setHeartTick] = useState(Date.now());
  const [rankingMessage, setRankingMessage] = useState("");
  /** 게임 방법. 처음 온 사람은 안내가 끝나면 바로 한 판을 시작한다 */
  const [onboarding, setOnboarding] = useState<"first" | "again" | null>(null);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [lobbyRoute, setLobbyRoute] = useState<LobbyRoute>("home");
  /** 메뉴 화면이 들어오는 쪽 */
  const [side, setSide] = useState<1 | -1>(1);
  /** 로비로 돌아왔을 때 초점을 둘 단추. 처음 열 때는 없다. */
  const lobbyFocus = useRef<LobbyRoute | null>(null);
  const [profileStats, setProfileStats] = useState<PlayerStats | null>(null);
  const [profileStatsLoading, setProfileStatsLoading] = useState(false);
  const [versusResult, setVersusResult] = useState<VersusFinishResult | null>(null);
  const [notice, setNotice] = useState({ id: 0, text: "" });
  const notify = useCallback(
    (text: string) => setNotice((last) => ({ id: last.id + 1, text })),
    [],
  );

  const playerInitRef = useRef(false);
  const heartClaimingRef = useRef(false);
  const startingRef = useRef(false);

  const [prize, setPrize] = useState<(Prize & { id: number }) | null>(null);
  const showPrize = useCallback(
    (next: Prize) => setPrize((last) => ({ ...next, id: (last?.id ?? 0) + 1 })),
    [],
  );
  const hidePrize = useCallback(() => setPrize(null), []);

  const syncProgressStars = (profile: PlayerProfile) => {
    const nextProgress = normalizeProgress({ ...progress, stars: profile.stars });
    setProgress(nextProgress);
    saveProgress(nextProgress);
  };
  const ranking = useRanking();
  const { refresh: refreshRanking } = ranking;
  const currentDayKey = getTodayKey(heartTick);
  const rewards = useRewards({
    player,
    day: currentDayKey,
    onProfile: (profile) => {
      setPlayer(profile);
      syncProgressStars(profile);
    },
    notify,
    onSettled: setHeartMessage,
    onPrize: showPrize,
  });

  const dailyQuest = rewards.daily?.mission ?? pickDailyMission(currentDayKey, best);
  const dailyDone = rewards.daily?.claimed ?? progress.completedDailyKeys.includes(currentDayKey);

  useEffect(() => {
    void logTelemetryEvent("session_start", { route: "lobby" });
    return () => {
      void logTelemetryEvent("session_end", { route: lobbyRoute });
    };
    // Session telemetry should capture mount/unmount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 단추를 누르는 소리는 한곳에서 낸다
  useEffect(() => {
    const press = (event: MouseEvent) => {
      if (!(event.target as Element).closest("button")) return;
      unlockSound();
      sfx.press();
    };
    document.addEventListener("click", press);
    return () => document.removeEventListener("click", press);
  }, []);

  const mainCharacter = (player?.mainCharacter ?? "puppy") as Animal;
  useEffect(() => {
    if (playerLoading) return;
    const timer = window.setTimeout(warmUp, 900, mainCharacter);
    return () => window.clearTimeout(timer);
  }, [playerLoading, mainCharacter]);

  useEffect(() => {
    if (playerInitRef.current) return;
    playerInitRef.current = true;
    const savedName = localStorage.getItem(NICKNAME_KEY);
    const initialName = savedName ? sanitizeNickname(savedName) : "";
    if (initialName) setNickname(initialName);
    if (!localStorage.getItem(ONBOARDING_KEY)) setOnboarding("first");
    setPlayerLoading(true);
    void ensurePlayer(initialName)
      .then(async (loaded) => {
        // 예전 기록으로 이미 조건을 채운 동물을 연다
        const { profile } = await openCharacters(loaded).catch(() => ({ profile: loaded }));
        setPlayer(profile);
        setNickname(profile.nickname);
        setBest((currentBest) => Math.max(currentBest, profile.bestScore));
        const legacyProgress = loadProgress();
        const nextProgress = hasProfileProgress(profile)
          ? progressFromPlayer(profile)
          : legacyProgress;
        setProgress(nextProgress);
      })
      .finally(() => setPlayerLoading(false));
    void refreshRanking();
  }, [refreshRanking]);

  useEffect(() => {
    if (!player) setProfileStats(null);
  }, [player]);

  useEffect(() => {
    if (!player || lobbyRoute !== "profile") return;

    let cancelled = false;
    setProfileStatsLoading(true);
    void getPlayerStats(player)
      .then((result) => {
        if (cancelled) return;
        setProfileStats(result.stats);
      })
      .catch(() => {
        if (cancelled) return;
        setProfileStats(buildPlayerStats(player));
      })
      .finally(() => {
        if (!cancelled) setProfileStatsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lobbyRoute, player]);

  // 하트를 기다릴 때만 1초마다 센다. 판이 도는 동안에는 멈춘다.
  const recovering = Boolean(player && player.hearts < MAX_HEARTS);
  useEffect(() => {
    if (phase === "playing") return;
    setHeartTick(Date.now());
    const tick = window.setInterval(() => setHeartTick(Date.now()), recovering ? 1000 : 30_000);
    // 다른 앱에 다녀오는 사이 날이 바뀌었을 수 있다
    const back = () => !document.hidden && setHeartTick(Date.now());
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", back);
    };
  }, [phase, recovering]);

  // 판을 시작하거나 저장하는 중에는 하트를 건드리지 않는다(나중에 끝난 쪽이 덮어쓴다)
  const busy = phase === "playing" || starting || saving;
  useEffect(() => {
    if (!player || playerLoading || busy || heartClaimingRef.current) return;
    const readyProfile = recoverHearts(player, heartTick);
    if (readyProfile.hearts <= player.hearts) return;

    heartClaimingRef.current = true;
    void claimHeartTimer(player)
      .then((result) => {
        setPlayer(result.profile);
        // 하트가 찼으니 모자라다는 말만 지운다(지난 시즌 보상 같은 다른 안내는 남긴다)
        setHeartMessage((message) => (message === HEARTS_SHORT ? "" : message));
      })
      .catch(() => {
        setPlayer(readyProfile);
      })
      .finally(() => {
        heartClaimingRef.current = false;
      });
  }, [heartTick, player, playerLoading, busy]);

  const savePlayerName = () => {
    const cleanName = sanitizeNickname(nickname);
    setNickname(cleanName);
    localStorage.setItem(NICKNAME_KEY, cleanName);
    if (player && player.nickname !== cleanName) {
      const optimisticPlayer = { ...player, nickname: cleanName };
      setPlayer(optimisticPlayer);
      // 저장이 끝나는 사이에 하트나 별이 바뀔 수 있으므로 이름만 반영한다
      void savePlayerNickname(optimisticPlayer, cleanName).then((saved) =>
        setPlayer((current) => current && { ...current, nickname: saved.nickname }),
      );
    }
    return cleanName;
  };

  const handleSaveNickname = () => {
    savePlayerName();
    notify("이름을 바꿨어요.");
  };

  /** 다른 프로필로 바뀌었을 때 화면에 보이는 값을 함께 맞춘다. */
  const applyProfile = (profile: PlayerProfile) => {
    setPlayer(profile);
    setNickname(profile.nickname);
    const nextProgress = progressFromPlayer(profile);
    setProgress(nextProgress);
    saveProgress(nextProgress);
  };

  const savedName = useRef<string | undefined>(undefined);
  useEffect(() => {
    savedName.current = player?.nickname;
  }, [player?.nickname]);

  // 다른 탭에서 받은 별과 기록을 이 탭의 옛 기록으로 덮어쓰지 않게 바로 따라간다
  useEffect(
    () =>
      watchLocalPlayer((profile) => {
        setPlayer(profile);
        // 이름을 고치는 중이 아니면 다른 탭에서 바꾼 이름도 따라간다
        const before = savedName.current;
        setNickname((typed) => (typed === before ? profile.nickname : typed));
        setProgress(progressFromPlayer(profile));
        setBest((currentBest) => Math.max(currentBest, profile.bestScore));
      }),
    [],
  );

  const account = useAccount({
    player,
    saveName: savePlayerName,
    onLinked: (profile) => {
      setPlayer(profile);
      setNickname(profile.nickname);
    },
    onRestored: (profile) => {
      applyProfile(profile);
      setBest((currentBest) => Math.max(currentBest, profile.bestScore));
    },
    onDeleted: async () => {
      setPlayerLoading(true);
      try {
        const fresh = await ensurePlayer(nickname);
        applyProfile(fresh);
        setBest(fresh.bestScore);
        void refreshRanking();
        setHeartMessage("처음부터 새로 시작해요");
      } finally {
        setPlayerLoading(false);
      }
    },
  });
  const social = useSocial(player, isFirebaseConfigured && lobbyRoute === "social", notify);

  const showOnboarding = () => {
    setOnboardingStep(0);
    setOnboarding("again");
  };

  const closeOnboarding = () => {
    void logTelemetryEvent("tutorial_step", { step: onboardingStep, action: "close" });
    localStorage.setItem(ONBOARDING_KEY, "1");
    setOnboarding(null);
    setOnboardingStep(0);
  };

  const handleOnboardingStepChange = (step: number) => {
    void logTelemetryEvent("tutorial_step", { step, action: "view" });
    setOnboardingStep(step);
  };

  const advanceOnboarding = () => {
    if (onboardingStep >= onboardingSteps.length - 1) {
      closeOnboarding();
      if (onboarding === "first") void startGame();
      return;
    }
    setOnboardingStep((step) => {
      const nextStep = step + 1;
      void logTelemetryEvent("tutorial_step", { step: nextStep, action: "next" });
      return nextStep;
    });
  };

  const startGame = async (
    mode: MatchMode = "rush",
    stage: number | null = null,
    level?: RivalLevel,
  ) => {
    if (startingRef.current) return;
    if (playerLoading) {
      setHeartMessage("기록을 불러오고 있어요.");
      return;
    }
    unlockSound();
    startingRef.current = true;
    setStarting(true);
    try {
      const next = await prepareRun(mode, stage, level);
      if (!next) return;
      run?.rush.destroy();
      setRun(next);
      setFinished(null);
      setVersusResult(null);
      setRankingMessage("");
      enter("playing");
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  /** 하트가 드는 판이면 하트를 쓰고 매치를 연다. 시작하지 못하면 이유를 남기고 null을 돌려준다. */
  const prepareRun = async (
    mode: MatchMode,
    stage: number | null,
    level?: RivalLevel,
  ): Promise<Run | null> => {
    const cleanName = savePlayerName();
    if (!player) {
      setHeartMessage("기록을 다시 불러오고 있어요.");
      setPlayerLoading(true);
      setPlayer(await ensurePlayer(cleanName));
      setPlayerLoading(false);
      return null;
    }

    let paid: Awaited<ReturnType<typeof spendHeart>>;
    try {
      const ready = recoverHearts({ ...player, nickname: cleanName });
      paid = needsHeart(mode) ? await spendHeart(ready) : { spent: true, profile: ready };
    } catch (error) {
      setHeartMessage(error instanceof Error ? error.message : "하트를 사용할 수 없어요.");
      return null;
    }
    setPlayer(paid.profile);
    if (!paid.spent) {
      setHeartMessage(HEARTS_SHORT);
      return null;
    }

    let versus: VersusQueueResult | null = null;
    let match: MatchStartResult;
    try {
      if (mode === "versus") {
        versus = await queueVersus(paid.profile, level);
        match = versus.match;
      } else {
        match = await startMatch({
          matchId: createRunId(),
          playerUid: paid.profile.uid,
          mode,
        });
      }
    } catch (error) {
      if (needsHeart(mode)) setPlayer(await refundHeart(paid.profile).catch(() => paid.profile));
      setHeartMessage(error instanceof Error ? error.message : "매치를 시작하지 못했어요.");
      return null;
    }

    const mainAnimal = paid.profile.mainCharacter;
    void logTelemetryEvent("match_start", { mode: match.mode, savedOnline: match.savedOnline });
    setHeartMessage("");
    const replay: ReplayMove[] = [];
    const target = versus?.opponent.scoreTarget ?? null;
    const help = Boolean(stage && needsStageHelp(paid.profile, stage));
    const rush = new Rush({
      random: createSeededRandom(match.seed),
      mission: pickMission(progress),
      // 세 번째 스테이지부터는 집게를 쓰는 기계가 나온다
      specialsUnlocked: clawOpen(progress.level, paid.profile.totalPlays) || (stage ?? 0) >= 3,
      // 바로 다시 할 때는 기다리는 시간을 줄인다
      counts: phase === "ended" ? 1 : 3,
      pace: target
        ? rivalPace(target, createSeededRandom(`${match.seed}:rival`))
        : stage
          ? null
          : loadPace(best),
      duel: Boolean(target),
      marks: runMarks(best, stage, target),
      onMove: ([r, c], dir) =>
        replay.push({ r, c, dir, t: Math.max(0, Date.now() - match.startedAtMs) }),
      onEnd: (result) => liveRef.current.finish(result),
      ...stageSetup(stage, runPerk(mainAnimal, paid.profile.characterLevels[mainAnimal]), help),
      // 처음 몇 판은 밀 곳을 일찍 알려 준다
      hintMs: paid.profile.totalPlays < 3 ? 3200 : undefined,
      owned: paid.profile.inventory,
      onSpend: (kind) => liveRef.current.spend(kind),
    });
    return { rush, match, versus, stage, help, replay };
  };

  /** 가진 도움 아이템을 썼다. 판을 그만두거나 새로고침해도 되돌아오지 않게 바로 저장한다. */
  const spendItem = (kind: BoosterKey) => {
    if (!player) return;
    const next = takeInventoryItem(player, kind);
    setPlayer(next);
    void persistPlayerProfile(next).catch(() => {});
  };

  const showStart = (route: LobbyRoute = run?.stage ? "world" : "home") => {
    run?.rush.destroy();
    setRun(null);
    setFinished(null);
    enter("start");
    // 월드에서 시작한 판은 월드로 돌아간다
    setLobbyRoute(route);
    notify("");
    lobbyFocus.current = "home";
    setRankingMessage("");
    setVersusResult(null);
    void refreshRanking();
  };

  /** 도중에 나간 월드 판은 놓친 것으로, 대전은 진 것으로 친다. */
  const quitRun = async () => {
    showStart();
    if (!run || !player) return;
    if (run.stage) recordStageTry(player, run.stage, false);
    if (!run.versus) return;
    const settled = await finishVersus(player, run.match.matchId, 0).catch(() => null);
    if (!settled) return;
    setPlayer(settled.profile);
    setHeartMessage(`대전을 그만둬서 RP가 ${-settled.rpDelta} 줄었어요`);
  };

  const finishRun = async (result: RushResult) => {
    if (!run) return;
    const { match, versus, stage, replay } = run;
    const { score, maxCombo, feverCount, stats } = result;
    const reward = resolveRunReward(
      score,
      maxCombo,
      feverCount,
      stats,
      result.missionDone,
      dailyQuest,
      progress,
      currentDayKey,
      player?.totalPlays ?? 0,
    );
    setProgress(reward.profile);
    saveProgress(reward.profile);
    const stars = stage ? stageStars(stage, score) : 0;
    setFinished({
      result,
      previousBest: best,
      reward: reward.summary,
      opened: [],
      gathered: [],
      stage: stage
        ? {
            stage,
            stars,
            before: rewards.stages?.stars[String(stage)] ?? 0,
            next: stars > 0 ? Math.min(STAGE_COUNT, stage + 1) : stage,
            help: Boolean(player && score > 0 && recordStageTry(player, stage, stars > 0)),
          }
        : null,
    });
    // 월드 기계는 규칙이 달라 점수가 더 나오므로 최고 기록과 랭킹에는 넣지 않는다
    if (!stage && score > best) {
      setBest(score);
      localStorage.setItem(BEST_KEY, String(score));
      savePace(score, result.trail);
    }
    enter("ended");
    setSaving(true);
    setRankingMessage(score > 0 ? "기록을 저장하고 있어요." : "");

    // 결과 화면은 바로 보여 주고 저장은 뒤에서 한다
    try {
      const message = await saveRun(
        { match, versus, stage, replay },
        result,
        reward,
        player,
        nickname,
        {
          refunded: setPlayer,
          saved: (profile) => {
            setPlayer(profile);
            const nextProgress = progressFromPlayer(profile);
            setProgress(nextProgress);
            saveProgress(nextProgress);
          },
          versus: setVersusResult,
          stages: rewards.setStages,
          opened: (opened) => setFinished((last) => last && { ...last, opened }),
          gathered: (gathered) => setFinished((last) => last && { ...last, gathered }),
        },
      );
      setRankingMessage(message);
    } finally {
      setSaving(false);
      void refreshRanking();
    }
  };

  // 엔진이 부르는 순간의 최신 상태로 저장한다
  const liveRef = useRef({ finish: (_: RushResult) => {}, spend: (_: BoosterKey) => {} });
  useEffect(() => {
    liveRef.current = { finish: (result) => void finishRun(result), spend: spendItem };
  });

  const share = async () => {
    if (!finished) return;
    const { score, maxCombo } = finished.result;
    const text = `말랑에서 ${formatNumber(score)}점, 최대 ${maxCombo}콤보를 냈어요! 같이 뽑아요.`;
    const url = `${window.location.origin}${window.location.pathname}`;
    if (navigator.share) {
      await navigator.share({ title: "말랑", text, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setRankingMessage("결과를 복사했어요. 원하는 곳에 붙여 넣으세요.");
    } catch {
      setRankingMessage("이 브라우저에서는 공유할 수 없어요.");
    }
  };

  const activePlayer = player ? recoverHearts(player, heartTick) : null;
  const nextHeartAt = activePlayer ? getNextHeartAt(activePlayer) : null;
  const heartWait = nextHeartAt ? formatHeartWait(nextHeartAt - heartTick) : null;
  const hearts = activePlayer?.hearts ?? 0;
  const idle = !playerLoading && !starting && !saving;
  const canStart = idle && hearts > 0;
  const canPlay = (mode: MatchMode) => (needsHeart(mode) ? canStart : idle);
  const rivals = useMemo(() => (player ? localRivals(player) : []), [player]);

  const rankingSheet = ranking.open && (
    <Suspense>
      <RankingModal {...ranking.modal} online={isOnline(activePlayer)} />
    </Suspense>
  );

  const closeMeta = useCallback(() => {
    lobbyFocus.current = lobbyRoute;
    setLobbyRoute("home");
  }, [lobbyRoute]);
  const openRoute = (route: LobbyRoute) => {
    notify("");
    setHeartMessage("");
    setPrize(null);
    setSide(tabSide(lobbyRoute, route));
    if (route === "home") closeMeta();
    else setLobbyRoute(route);
  };
  useBack(
    phase !== "start" ||
      lobbyRoute !== "home" ||
      ranking.open ||
      account.open ||
      onboarding !== null,
    () => {
      if (ranking.open) ranking.close();
      else if (account.open) account.close();
      else if (onboarding) closeOnboarding();
      else if (phase === "playing" && run) {
        // 판이 통째로 사라지지 않게 멈추기만 한다
        if (run.rush.hud.paused) run.rush.resume();
        else run.rush.pause();
      } else if (phase === "ended") showStart();
      else closeMeta();
    },
  );

  /** 받을 보상이 있는 화면 */
  const alerts = {
    daily:
      rewards.checkin?.claimedToday === false ||
      rewards.weekly?.missions.some((item) => item.completed && !item.claimed),
    pass: rewards.pass?.tiers.some(
      (tier) =>
        tier.unlocked &&
        (!tier.claimed.free || (rewards.pass?.premium && tier.premium && !tier.claimed.premium)),
    ),
    collection: ANIMALS.some((animal) => rewards.dolls && canClaimDoll(rewards.dolls, animal)),
  };

  const drapes = scenes > 0 && <Drapes key={scenes} />;

  if (phase === "playing" && run) {
    return (
      <>
        <PlayScreen
          key={run.match.matchId}
          rush={run.rush}
          buddy={mainCharacter}
          best={best}
          stage={run.stage}
          help={run.help}
          rival={run.versus?.opponent.nickname ?? null}
          onQuit={() => void quitRun()}
        />
        {drapes}
      </>
    );
  }

  if (phase === "ended" && finished) {
    return (
      <>
        <ResultScreen
          result={finished.result}
          previousBest={finished.previousBest}
          reward={finished.reward}
          opened={finished.opened}
          gathered={finished.gathered}
          progress={progress}
          mainCharacter={mainCharacter}
          hearts={hearts}
          heartWait={heartWait}
          costsHeart={needsHeart(run?.match.mode ?? "rush")}
          canReplay={canPlay(run?.match.mode ?? "rush")}
          saving={saving}
          stage={finished.stage}
          versus={run?.versus ?? null}
          versusResult={versusResult}
          rankingMessage={heartMessage || rankingMessage}
          onReplay={() => void startGame(run?.match.mode, finished.stage?.next, run?.versus?.level)}
          onLobby={() => showStart()}
          onCollection={() => showStart("collection")}
          onRanking={ranking.show}
          onShare={() => void share()}
        />
        {drapes}
        {rankingSheet}
      </>
    );
  }

  return (
    <>
      {lobbyRoute === "home" ? (
        <LobbyHome
          nickname={nickname}
          mainCharacter={mainCharacter}
          level={progress.level}
          levelPercent={levelProgressPercent(progress)}
          hearts={hearts}
          heartWait={heartWait}
          stars={activePlayer?.stars ?? progress.stars}
          best={best}
          daily={{
            title: dailyQuest.title,
            done: dailyDone,
            stars: dailyQuest.rewardStars,
            streak: progress.streak,
          }}
          alerts={alerts}
          message={heartMessage}
          focusOn={lobbyFocus}
          loading={playerLoading}
          canStart={canPlay("rush")}
          onStart={() => void startGame()}
          onOpen={openRoute}
          onRanking={ranking.show}
          onHelp={showOnboarding}
          onAccount={account.show}
        />
      ) : (
        <main
          className="screen meta"
          data-route={lobbyRoute}
          data-side={side}
          onPointerDown={unlockSound}
        >
          <Scene kind={lobbyRoute === "world" ? "yard" : "curtain"} />
          <Suspense>
            <LobbyMetaScreen
              route={lobbyRoute}
              player={activePlayer}
              stars={activePlayer?.stars ?? progress.stars}
              hearts={hearts}
              heartWait={heartWait}
              quest={{
                ...dailyQuest,
                done: dailyDone,
                streak: liveStreak(progress, currentDayKey),
              }}
              mainCharacter={mainCharacter}
              notice={notice}
              onNotify={notify}
              rewards={rewards}
              profileStats={profileStats ?? (activePlayer && buildPlayerStats(activePlayer))}
              profileStatsLoading={profileStatsLoading}
              social={social}
              rivals={rivals}
              versusStarting={starting}
              canStart={canStart}
              onBack={closeMeta}
              onPlayStage={(stage) => void startGame("stage", stage)}
              nickname={nickname}
              onNicknameChange={setNickname}
              onSaveNickname={handleSaveNickname}
              onOpenShop={() => openRoute("shop")}
              onStartVersus={(level) => void startGame("versus", null, level)}
            />
          </Suspense>
          <TabBar current={lobbyRoute} alerts={alerts} onOpen={openRoute} />
        </main>
      )}
      {prize && <PrizePop key={prize.id} prize={prize} onDone={hidePrize} />}
      {drapes}
      {rankingSheet}
      {account.open && (
        <Suspense>
          <AccountModal player={activePlayer} {...account.modal} />
        </Suspense>
      )}
      {onboarding && (
        <Suspense>
          <OnboardingModal
            step={onboardingStep}
            first={onboarding === "first"}
            onStepChange={handleOnboardingStepChange}
            onNext={advanceOnboarding}
            onClose={closeOnboarding}
          />
        </Suspense>
      )}
    </>
  );
}
