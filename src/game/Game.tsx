import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { claimAdReward } from "@/lib/adRewards";
import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import { recordGuildContribution } from "@/lib/guild";
import {
  fetchLeaderboard,
  sanitizeNickname,
  saveScore,
  type LeaderboardAudience,
  type LeaderboardEntry,
  type LeaderboardScope,
} from "@/lib/leaderboard";
import {
  claimDailyCheckin,
  claimWeeklyMission,
  claimSeasonPassReward,
  clearStage,
  getCharacterDex,
  getDailyCheckinStatus,
  getDailyMissionStatus,
  getSeasonPassStatus,
  getShopItems,
  getStageProgress,
  getWeeklyMissionStatus,
  levelUpCharacter,
  openCharacters,
  purchaseShopItem,
  setMainCharacter as saveMainCharacter,
  type CharacterDexEntry,
  type DailyCheckinStatus,
  type DailyMissionStatus,
  type SeasonPassStatus,
  type SeasonPassTrack,
  type ShopItem,
  type StageProgress,
  type WeeklyMissionStatus,
} from "@/lib/liveOps";
import {
  createSeededRandom,
  finishMatch,
  startMatch,
  type MatchMode,
  type MatchStartResult,
  type ReplayMove,
} from "@/lib/matchSession";
import {
  finishVersus,
  queueVersus,
  type VersusFinishResult,
  type VersusQueueResult,
} from "@/lib/versus";
import { logTelemetryEvent } from "@/lib/telemetry";
import {
  buildPlayerStats,
  claimHeartTimer,
  getNextHeartAt,
  ensurePlayer,
  getPlayerStats,
  MAX_HEARTS,
  persistPlayerProfile,
  recordRunProgress,
  recoverHearts,
  refundHeart,
  savePlayerNickname,
  spendHeart,
  takeInventoryItem,
  type CharacterId,
  type PlayerProfile,
  type PlayerStats,
} from "@/lib/player";
import { TILE_SIZES, bodyImg, tileImg } from "./art";
import { FRAME_SET, FRAME_SIZES } from "./Board";
import { ANIMALS, type Animal } from "./engine";
import { STAGE_COUNT, rivalPace, runMarks, stageStars } from "./goals";
import { LobbyHome } from "./LobbyHome";
import { PlayScreen } from "./PlayScreen";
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
  formatHeartWait,
  formatNumber,
  hasProfileProgress,
  levelProgressPercent,
  loadPace,
  loadProgress,
  normalizeProgress,
  onboardingSteps,
  pickDailyQuest,
  pickMission,
  progressFromPlayer,
  resolveRunReward,
  runPerk,
  savePace,
  saveProgress,
  todayKey,
  josa,
} from "./rules";
import { Rush, type RushResult } from "./rush";
import { Scene } from "./Scene";
import { sfx, unlockSound } from "./sound";
import { useAccount } from "./useAccount";
import { useBack } from "./useBack";
import { useSocial } from "./useSocial";

const loadPanels = () => import("./panels");
const LobbyMetaScreen = lazy(() => loadPanels().then((m) => ({ default: m.LobbyMetaScreen })));
const loadSheets = () => import("./sheets");
const RankingModal = lazy(() => loadSheets().then((m) => ({ default: m.RankingModal })));
const AccountModal = lazy(() => loadSheets().then((m) => ({ default: m.AccountModal })));
const OnboardingModal = lazy(() => loadSheets().then((m) => ({ default: m.OnboardingModal })));

type Phase = "start" | "playing" | "ended";

/** 한 판. 진행은 rush가 맡고, 여기에는 그 판을 저장하는 데 필요한 정보만 둔다. */
interface Run {
  rush: Rush;
  match: MatchStartResult;
  versus: VersusQueueResult | null;
  /** 도전 중인 월드 스테이지 */
  stage: number | null;
  replay: ReplayMove[];
}

/** 끝난 판의 결과 화면 정보. */
interface Finished {
  result: RushResult;
  previousBest: number;
  reward: RewardSummary;
  stage: StageResult | null;
  /** 이 판으로 새로 만난 동물의 이름 */
  opened: string[];
}

/** 첫 화면을 띄운 뒤 한가할 때 보드 그림과 메뉴 화면을 받아 둔다. */
function warmUp(buddy: Animal) {
  // 못 받아도 게임은 되고, 화면을 열 때 다시 받는다
  void Promise.allSettled([loadPanels(), loadSheets()]);
  new Image().src = bodyImg[buddy];
  const frame = new Image();
  frame.sizes = FRAME_SIZES;
  frame.srcset = FRAME_SET;
  for (const animal of ANIMALS) {
    const image = new Image();
    image.sizes = TILE_SIZES;
    image.srcset = tileImg[animal].srcSet;
  }
}

export default function Game() {
  const [phase, setPhase] = useState<Phase>("start");
  const [run, setRun] = useState<Run | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY)) || 0);
  const [progress, setProgress] = useState<ProgressProfile>(loadProgress);
  const [nickname, setNickname] = useState("");
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [playerLoading, setPlayerLoading] = useState(true);
  const [heartMessage, setHeartMessage] = useState("");
  const [heartTick, setHeartTick] = useState(Date.now());
  const [leaderboards, setLeaderboards] = useState<Record<LeaderboardScope, LeaderboardEntry[]>>({
    today: [],
    weekly: [],
    all: [],
  });
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [rankingMessage, setRankingMessage] = useState("");
  const [rankingOpen, setRankingOpen] = useState(false);
  const [rankingScope, setRankingScope] = useState<LeaderboardScope>("weekly");
  const [rankingAudience, setRankingAudience] = useState<LeaderboardAudience>("global");
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [lobbyRoute, setLobbyRoute] = useState<LobbyRoute>("home");
  /** 로비로 돌아왔을 때 초점을 둘 단추. 처음 열 때는 없다. */
  const lobbyFocus = useRef<LobbyRoute | null>(null);
  const [shopItems, setShopItems] = useState<ShopItem[]>([]);
  const [dailyStatus, setDailyStatus] = useState<DailyCheckinStatus | null>(null);
  const [dailyMissionStatus, setDailyMissionStatus] = useState<DailyMissionStatus | null>(null);
  const [weeklyMissionStatus, setWeeklyMissionStatus] = useState<WeeklyMissionStatus | null>(null);
  const [seasonPassStatus, setSeasonPassStatus] = useState<SeasonPassStatus | null>(null);
  const [stageProgress, setStageProgress] = useState<StageProgress | null>(null);
  const [profileStats, setProfileStats] = useState<PlayerStats | null>(null);
  const [profileStatsLoading, setProfileStatsLoading] = useState(false);
  const [versusResult, setVersusResult] = useState<VersusFinishResult | null>(null);
  const [notice, setNotice] = useState({ id: 0, text: "" });
  const notify = useCallback(
    (text: string) => setNotice((last) => ({ id: last.id + 1, text })),
    [],
  );
  const [characterDex, setCharacterDex] = useState<CharacterDexEntry[]>([]);

  const playerInitRef = useRef(false);
  const heartClaimingRef = useRef(false);
  const startingRef = useRef(false);

  const currentDayKey = todayKey(heartTick);
  const dailyQuest = dailyMissionStatus?.mission ?? pickDailyQuest(currentDayKey);
  const dailyDone =
    dailyMissionStatus?.claimed ?? progress.completedDailyKeys.includes(currentDayKey);

  useEffect(() => {
    void logTelemetryEvent("session_start", { route: "lobby" });
    return () => {
      void logTelemetryEvent("session_end", { route: lobbyRoute });
    };
    // Session telemetry should capture mount/unmount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mainCharacter = (player?.mainCharacter ?? "puppy") as Animal;
  useEffect(() => {
    if (playerLoading) return;
    const timer = window.setTimeout(warmUp, 900, mainCharacter);
    return () => window.clearTimeout(timer);
  }, [playerLoading, mainCharacter]);

  const refreshLeaderboards = useCallback(async () => {
    setLeaderboardLoading(true);
    try {
      const [today, weekly, all] = await Promise.all([
        fetchLeaderboard("today", rankingAudience),
        fetchLeaderboard("weekly", rankingAudience),
        fetchLeaderboard("all", rankingAudience),
      ]);
      setLeaderboards({ today, weekly, all });
    } finally {
      setLeaderboardLoading(false);
    }
  }, [rankingAudience]);

  useEffect(() => {
    if (playerInitRef.current) return;
    playerInitRef.current = true;
    const savedName = localStorage.getItem(NICKNAME_KEY);
    const initialName = savedName ? sanitizeNickname(savedName) : "";
    if (initialName) setNickname(initialName);
    if (!localStorage.getItem(ONBOARDING_KEY)) setOnboardingOpen(true);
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
    void refreshLeaderboards();
  }, [refreshLeaderboards]);

  useEffect(() => {
    if (!rankingOpen) return;
    void refreshLeaderboards();
  }, [rankingOpen, rankingAudience, refreshLeaderboards]);

  useEffect(() => {
    void getShopItems().then(setShopItems);
  }, []);

  useEffect(() => {
    if (!player) {
      setDailyStatus(null);
      setDailyMissionStatus(null);
      setWeeklyMissionStatus(null);
      setSeasonPassStatus(null);
      setStageProgress(null);
      setProfileStats(null);
      setCharacterDex([]);
      return;
    }

    let cancelled = false;
    void Promise.all([
      getDailyCheckinStatus(player),
      getDailyMissionStatus(player),
      getWeeklyMissionStatus(player),
      getSeasonPassStatus(player),
      getStageProgress(player),
      getCharacterDex(player),
    ]).then(
      ([
        nextDailyStatus,
        nextDailyMissionStatus,
        nextWeeklyMissionStatus,
        nextSeasonPassStatus,
        nextStageProgress,
        nextCharacterDex,
      ]) => {
        if (cancelled) return;
        setDailyStatus(nextDailyStatus);
        setDailyMissionStatus(nextDailyMissionStatus);
        setWeeklyMissionStatus(nextWeeklyMissionStatus);
        setSeasonPassStatus(nextSeasonPassStatus);
        setStageProgress(nextStageProgress);
        setCharacterDex(nextCharacterDex);
      },
    );

    return () => {
      cancelled = true;
    };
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
    return () => window.clearInterval(tick);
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
        // 안내 문구가 다음 하트까지 남은 시간을 가리지 않게 비운다
        setHeartMessage("");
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
        setHeartMessage("새 게스트 계정을 준비했어요.");
      } finally {
        setPlayerLoading(false);
      }
    },
  });
  const social = useSocial(player, lobbyRoute === "social", notify);

  const showOnboarding = () => {
    setOnboardingStep(0);
    setOnboardingOpen(true);
  };

  const closeOnboarding = () => {
    void logTelemetryEvent("tutorial_step", { step: onboardingStep, action: "close" });
    localStorage.setItem(ONBOARDING_KEY, "1");
    setOnboardingOpen(false);
    setOnboardingStep(0);
  };

  const handleOnboardingStepChange = (step: number) => {
    void logTelemetryEvent("tutorial_step", { step, action: "view" });
    setOnboardingStep(step);
  };

  const advanceOnboarding = () => {
    if (onboardingStep >= onboardingSteps.length - 1) {
      closeOnboarding();
      return;
    }
    setOnboardingStep((step) => {
      const nextStep = step + 1;
      void logTelemetryEvent("tutorial_step", { step: nextStep, action: "next" });
      return nextStep;
    });
  };

  const syncProgressStars = (profile: PlayerProfile) => {
    const nextProgress = normalizeProgress({ ...progress, stars: profile.stars });
    setProgress(nextProgress);
    saveProgress(nextProgress);
  };

  const handleClaimDaily = async () => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const result = await claimDailyCheckin(player);
      setPlayer(result.profile);
      setDailyStatus(result.status);
      syncProgressStars(result.profile);
      if (result.rewards.stars > 0) sfx.reward();
      notify(
        result.rewards.stars > 0
          ? `별 ${result.rewards.stars}개를 받았어요.`
          : "오늘 출석 보상은 이미 받았어요.",
      );
      void logTelemetryEvent("daily_claim", {
        granted: result.rewards.stars > 0,
        stars: result.rewards.stars,
      });
    } catch {
      notify("출석 저장에 실패했어요.");
    }
  };

  const handleClaimWeeklyMission = async (missionId: string) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const result = await claimWeeklyMission(player, missionId);
      setPlayer(result.profile);
      setWeeklyMissionStatus(result.status);
      syncProgressStars(result.profile);
      if (result.granted) sfx.reward();
      notify(result.granted ? `별 ${result.rewards.stars}개를 받았어요.` : result.message);
      void logTelemetryEvent("mission_claim", {
        missionId,
        period: "weekly",
        granted: result.granted,
        stars: result.rewards.stars,
      });
    } catch {
      notify("주간 미션 저장에 실패했어요.");
    }
  };

  const handlePurchaseItem = async (item: ShopItem) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const result = await purchaseShopItem(player, item);
      setPlayer(result.profile);
      syncProgressStars(result.profile);
      if (result.purchased) sfx.reward();
      notify(result.purchased ? `${josa(item.name, "을", "를")} 샀어요.` : result.message);
      void logTelemetryEvent("purchase", {
        productId: item.productId ?? item.id,
        price: item.price,
        currency: item.currency,
        purchased: result.purchased,
      });
    } catch {
      notify("상점 저장에 실패했어요.");
    }
  };

  const handleClaimAdReward = async () => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    void logTelemetryEvent("ad_request", { rewardType: "heart" });
    try {
      void logTelemetryEvent("ad_view", { rewardType: "heart", completed: true });
      const result = await claimAdReward(player, "heart");
      setPlayer(result.profile);
      syncProgressStars(result.profile);
      notify(
        result.rewards.hearts && result.rewards.hearts > 0
          ? "하트 1개를 받았어요."
          : "하트가 이미 가득 차 있어요.",
      );
      void logTelemetryEvent("ad_reward", {
        rewardType: "heart",
        granted: result.granted,
        alreadyGranted: result.alreadyGranted,
      });
    } catch {
      notify("광고 보상 지급에 실패했어요.");
    }
  };

  const handleClaimSeasonPassReward = async (level: number, track: SeasonPassTrack) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const result = await claimSeasonPassReward(player, { level, track });
      setPlayer(result.profile);
      setSeasonPassStatus(result.status);
      syncProgressStars(result.profile);
      if (result.granted) sfx.reward();
      notify(
        result.granted && result.rewards
          ? `${josa(result.rewards.label, "을", "를")} 받았어요.`
          : result.message,
      );
      void logTelemetryEvent("pass_claim", {
        level,
        track,
        granted: result.granted,
      });
    } catch {
      notify("패스 보상 저장에 실패했어요.");
    }
  };

  const handleSetMainCharacter = async (animal: CharacterId) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const nextPlayer = await saveMainCharacter(player, animal);
      setPlayer(nextPlayer);
      sfx.special();
      const name = characterDex.find((item) => item.animal === animal)?.name ?? "이 동물";
      notify(`이제 ${josa(name, "과", "와")} 함께해요.`);
    } catch {
      notify("대표 동물을 바꾸지 못했어요.");
    }
  };

  const handleLevelUpCharacter = async (character: CharacterDexEntry) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }

    try {
      const result = await levelUpCharacter(player, character.animal);
      setPlayer(result.profile);
      syncProgressStars(result.profile);
      if (result.leveled) sfx.reward();
      notify(
        result.leveled
          ? `${josa(character.name, "이", "가")} 레벨 ${josa(String(character.level + 1), "이", "가")} 됐어요.`
          : `별 ${result.cost}개가 필요해요.`,
      );
    } catch {
      notify("레벨을 올리지 못했어요.");
    }
  };

  const startGame = async (mode: MatchMode = "rush", stage: number | null = null) => {
    if (startingRef.current) return;
    if (playerLoading) {
      setHeartMessage("계정 정보를 준비 중이에요.");
      return;
    }
    unlockSound();
    startingRef.current = true;
    setStarting(true);
    try {
      const next = await prepareRun(mode, stage);
      if (!next) return;
      run?.rush.destroy();
      setRun(next);
      setFinished(null);
      setVersusResult(null);
      setRankingMessage("");
      setPhase("playing");
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  /** 하트를 쓰고 매치를 연다. 시작하지 못하면 이유를 남기고 null을 돌려준다. */
  const prepareRun = async (mode: MatchMode, stage: number | null): Promise<Run | null> => {
    const cleanName = savePlayerName();
    if (!player) {
      setHeartMessage("계정 정보를 다시 불러오는 중이에요.");
      setPlayerLoading(true);
      setPlayer(await ensurePlayer(cleanName));
      setPlayerLoading(false);
      return null;
    }

    let paid: Awaited<ReturnType<typeof spendHeart>>;
    try {
      paid = await spendHeart(recoverHearts({ ...player, nickname: cleanName }));
    } catch (error) {
      setHeartMessage(error instanceof Error ? error.message : "하트를 사용할 수 없어요.");
      return null;
    }
    setPlayer(paid.profile);
    if (!paid.spent) {
      setHeartMessage("하트가 부족해요. 채워지면 다시 할 수 있어요.");
      return null;
    }

    let versus: VersusQueueResult | null = null;
    let match: MatchStartResult;
    try {
      if (mode === "versus") {
        versus = await queueVersus(paid.profile);
        match = versus.match;
      } else {
        match = await startMatch({
          matchId: createRunId(),
          playerUid: paid.profile.uid,
          mode,
        });
      }
    } catch (error) {
      setPlayer(await refundHeart(paid.profile).catch(() => paid.profile));
      setHeartMessage(error instanceof Error ? error.message : "매치를 시작하지 못했어요.");
      return null;
    }

    const mainAnimal = paid.profile.mainCharacter;
    void logTelemetryEvent("match_start", { mode: match.mode, savedOnline: match.savedOnline });
    setHeartMessage("");
    const replay: ReplayMove[] = [];
    const target = versus?.opponent.scoreTarget ?? null;
    const rush = new Rush({
      random: createSeededRandom(match.seed),
      mission: pickMission(progress),
      specialsUnlocked: progress.level >= 3,
      // 바로 다시 할 때는 기다리는 시간을 줄인다
      counts: phase === "ended" ? 1 : 3,
      pace: target ? rivalPace(target, createSeededRandom(`${match.seed}:rival`)) : loadPace(best),
      duel: Boolean(target),
      marks: runMarks(best, stage, target),
      onMove: ([r, c], dir) =>
        replay.push({ r, c, dir, t: Math.max(0, Date.now() - match.startedAtMs) }),
      onEnd: (result) => liveRef.current.finish(result),
      perk: runPerk(mainAnimal, paid.profile.characterLevels[mainAnimal]),
      owned: paid.profile.inventory,
      onSpend: (kind) => liveRef.current.spend(kind),
    });
    return { rush, match, versus, stage, replay };
  };

  /** 가진 도움 아이템을 썼다. 판을 그만두거나 새로고침해도 되돌아오지 않게 바로 저장한다. */
  const spendItem = (kind: BoosterKey) => {
    if (!player) return;
    const next = takeInventoryItem(player, kind);
    setPlayer(next);
    void persistPlayerProfile(next).catch(() => {});
  };

  const showStart = () => {
    run?.rush.destroy();
    setRun(null);
    setFinished(null);
    setPhase("start");
    // 월드에서 시작한 판은 월드로 돌아간다
    setLobbyRoute(run?.stage ? "world" : "home");
    notify("");
    lobbyFocus.current = "home";
    setRankingMessage("");
    setVersusResult(null);
    void refreshLeaderboards();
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
    );
    setProgress(reward.profile);
    saveProgress(reward.profile);
    const stars = stage ? stageStars(stage, score) : 0;
    setFinished({
      result,
      previousBest: best,
      reward: reward.summary,
      opened: [],
      stage: stage
        ? {
            stage,
            stars,
            before: stageProgress?.stars[String(stage)] ?? 0,
            next: stars > 0 ? Math.min(STAGE_COUNT, stage + 1) : stage,
          }
        : null,
    });
    if (score > best) {
      setBest(score);
      localStorage.setItem(BEST_KEY, String(score));
      savePace(score, result.trail);
    }
    setPhase("ended");
    setSaving(true);
    setRankingMessage(score > 0 ? "기록을 저장하고 있어요." : "");

    // 결과 화면은 바로 보여 주고, 저장은 하트·별이 섞이지 않게 차례로 한다
    try {
      await saveRun(result, reward, { match, versus, stage, replay });
    } finally {
      setSaving(false);
      void refreshLeaderboards();
    }
  };

  const saveRun = async (
    { score, maxCombo, feverCount, stats }: RushResult,
    reward: ReturnType<typeof resolveRunReward>,
    { match, versus, stage, replay }: Omit<Run, "rush">,
  ) => {
    let accepted = false;
    try {
      const checked = await finishMatch({
        matchId: match.matchId,
        playerUid: player?.uid,
        mode: match.mode,
        seed: match.seed,
        startedAtMs: match.startedAtMs,
        score,
        maxCombo,
        matchedCells: stats.matchedCells,
        specialTriggers: stats.specialTriggers,
        feverCount,
        rewards: { xp: reward.summary.xp, stars: reward.summary.stars },
        replay,
      });
      accepted = checked.accepted;
    } catch {
      accepted = false;
    }
    void logTelemetryEvent("match_finish", { mode: match.mode, score, maxCombo, accepted });

    if (score <= 0) {
      if (player) setPlayer(await refundHeart(player));
      setRankingMessage("0점은 저장하지 않아요. 하트를 돌려드렸어요.");
      return;
    }

    let trouble = accepted ? "" : "판 검증에 실패해서 보상을 받지 못했어요.";
    if (player && accepted) {
      try {
        let nextPlayer = await recordRunProgress(player, reward.profile, {
          matchId: match.matchId,
          score,
          matchedCells: stats.matchedCells,
          maxCombo,
          specialTriggers: stats.specialTriggers,
          feverCount,
        });
        if (versus) {
          try {
            const settled = await finishVersus(nextPlayer, match.matchId, score);
            nextPlayer = settled.profile;
            setVersusResult(settled);
          } catch {
            trouble = "대전 결과를 확정하지 못했어요. 잠시 뒤 다시 확인해 주세요.";
          }
        }
        const stars = stage ? stageStars(stage, score) : 0;
        if (stage && stars > 0) {
          try {
            const cleared = await clearStage(nextPlayer, { stageId: stage, stars, score });
            nextPlayer = cleared.profile;
            setStageProgress(cleared.progress);
          } catch {
            trouble = "스테이지 별을 저장하지 못했어요. 연결을 확인해 주세요.";
          }
        }
        await recordGuildContribution(nextPlayer, score).catch(() => null);
        const dex = await openCharacters(nextPlayer).catch(() => null);
        if (dex?.opened.length) {
          nextPlayer = dex.profile;
          setFinished((last) => last && { ...last, opened: dex.opened });
        }
        setPlayer(nextPlayer);
        const nextProgress = progressFromPlayer(nextPlayer);
        setProgress(nextProgress);
        saveProgress(nextProgress);
      } catch {
        trouble = "보상을 저장하지 못했어요. 연결을 확인해 주세요.";
      }
    }

    try {
      const entry = await saveScore({
        runId: match.matchId,
        playerUid: player?.uid,
        nickname: sanitizeNickname(nickname),
        score,
        maxCombo,
        feverCount,
      });
      setRankingMessage(
        trouble ||
          (entry.savedOnline
            ? "주간 랭킹에 올렸어요"
            : player?.authMode === "firebase" && isFirebaseConfigured
              ? "연결이 불안정해서 이 기기에만 저장했어요"
              : "이 기기의 주간 랭킹에 저장했어요"),
      );
    } catch {
      setRankingMessage(trouble || "랭킹에 올리지 못했어요. 연결을 확인해 주세요.");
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
    const text = `ANI PANG PARTY에서 ${formatNumber(score)}점, 최대 ${maxCombo}콤보를 냈어요!`;
    if (navigator.share) {
      await navigator.share({ title: "ANI PANG PARTY", text }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setRankingMessage("결과를 복사했어요. 원하는 곳에 붙여 넣으세요.");
    } catch {
      setRankingMessage("이 브라우저에서는 공유할 수 없어요.");
    }
  };

  const activePlayer = player ? recoverHearts(player, heartTick) : null;
  const nextHeartAt = activePlayer ? getNextHeartAt(activePlayer) : null;
  const heartWait = nextHeartAt ? formatHeartWait(nextHeartAt - heartTick) : null;
  const hearts = activePlayer?.hearts ?? 0;
  const canStart = !playerLoading && !starting && !saving && hearts > 0;

  const ranking = rankingOpen && (
    <Suspense>
      <RankingModal
        leaderboards={leaderboards}
        scope={rankingScope}
        onScopeChange={setRankingScope}
        audience={rankingAudience}
        onAudienceChange={setRankingAudience}
        loading={leaderboardLoading}
        online={activePlayer?.authMode === "firebase"}
        onClose={() => setRankingOpen(false)}
      />
    </Suspense>
  );

  const closeMeta = useCallback(() => {
    lobbyFocus.current = lobbyRoute;
    setLobbyRoute("home");
  }, [lobbyRoute]);
  useBack(
    phase !== "start" || lobbyRoute !== "home" || rankingOpen || account.open || onboardingOpen,
    () => {
      if (rankingOpen) setRankingOpen(false);
      else if (account.open) account.close();
      else if (onboardingOpen) closeOnboarding();
      else if (phase === "playing" && run) {
        // 판이 통째로 사라지지 않게 멈추기만 한다
        if (run.rush.hud.paused) run.rush.resume();
        else run.rush.pause();
      } else if (phase === "ended") showStart();
      else closeMeta();
    },
  );

  if (phase === "playing" && run) {
    return (
      <PlayScreen
        key={run.match.matchId}
        rush={run.rush}
        specialsUnlocked={progress.level >= 3}
        buddy={mainCharacter}
        best={best}
        stage={run.stage}
        rival={run.versus?.opponent.nickname ?? null}
        onQuit={showStart}
      />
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
          progress={progress}
          mainCharacter={mainCharacter}
          hearts={hearts}
          heartWait={heartWait}
          canReplay={canStart}
          saving={saving}
          stage={finished.stage}
          versus={run?.versus ?? null}
          versusResult={versusResult}
          rankingMessage={heartMessage || rankingMessage}
          onReplay={() => void startGame(run?.match.mode, finished.stage?.next)}
          onLobby={showStart}
          onRanking={() => setRankingOpen(true)}
          onShare={() => void share()}
        />
        {ranking}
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
          best={best}
          leader={leaderboards.weekly[0] ?? null}
          daily={{
            title: dailyQuest.title,
            done: dailyDone,
            stars: dailyQuest.rewardStars,
            streak: progress.streak,
          }}
          alerts={{
            daily:
              dailyStatus?.claimedToday === false ||
              weeklyMissionStatus?.missions.some((item) => item.completed && !item.claimed),
            pass: seasonPassStatus?.tiers.some(
              (tier) =>
                tier.unlocked &&
                (!tier.claimed.free || (seasonPassStatus.premium && !tier.claimed.premium)),
            ),
          }}
          message={heartMessage}
          focusOn={lobbyFocus}
          loading={playerLoading}
          canStart={canStart}
          onStart={() => void startGame()}
          onOpen={(route) => {
            notify("");
            setHeartMessage("");
            setLobbyRoute(route);
          }}
          onRanking={() => setRankingOpen(true)}
          onHelp={showOnboarding}
          onAccount={account.show}
        />
      ) : (
        <main className="screen meta" data-route={lobbyRoute} onPointerDown={unlockSound}>
          <Scene kind={lobbyRoute === "world" ? "yard" : "curtain"} />
          <Suspense>
            <LobbyMetaScreen
              route={lobbyRoute}
              player={activePlayer}
              stars={activePlayer?.stars ?? progress.stars}
              hearts={hearts}
              mainCharacter={mainCharacter}
              notice={notice}
              onNotify={notify}
              shopItems={shopItems}
              dailyStatus={dailyStatus}
              weeklyMissionStatus={weeklyMissionStatus}
              seasonPassStatus={seasonPassStatus}
              stageProgress={stageProgress}
              profileStats={profileStats ?? (activePlayer && buildPlayerStats(activePlayer))}
              profileStatsLoading={profileStatsLoading}
              social={social}
              versusStarting={starting}
              characterDex={characterDex}
              canStart={canStart}
              onBack={closeMeta}
              onPlayStage={(stage) => void startGame("stage", stage)}
              nickname={nickname}
              onNicknameChange={setNickname}
              onSaveNickname={handleSaveNickname}
              onClaimDaily={() => void handleClaimDaily()}
              onClaimWeeklyMission={(missionId) => void handleClaimWeeklyMission(missionId)}
              onClaimPassReward={(level, track) => void handleClaimSeasonPassReward(level, track)}
              onOpenShop={() => {
                notify("");
                setLobbyRoute("shop");
              }}
              onPurchaseItem={(item) => void handlePurchaseItem(item)}
              onClaimAdReward={() => void handleClaimAdReward()}
              onSetMainCharacter={(animal) => void handleSetMainCharacter(animal)}
              onLevelUpCharacter={(character) => void handleLevelUpCharacter(character)}
              onStartVersus={() => void startGame("versus")}
            />
          </Suspense>
        </main>
      )}
      {ranking}
      {account.open && (
        <Suspense>
          <AccountModal player={activePlayer} {...account.modal} />
        </Suspense>
      )}
      {onboardingOpen && (
        <Suspense>
          <OnboardingModal
            step={onboardingStep}
            onStepChange={handleOnboardingStepChange}
            onNext={advanceOnboarding}
            onClose={closeOnboarding}
          />
        </Suspense>
      )}
    </>
  );
}
