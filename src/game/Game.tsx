import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { canClaimDoll } from "@shared/dolls";
import { NO_HEARTS } from "@shared/matches";
import { STAGE_COUNT } from "@shared/stages";
import { useHearts, useToday } from "./clock";
import { Drapes } from "./Drapes";
import { ANIMALS } from "./engine";
import { LobbyHome } from "./LobbyHome";
import { PrizePop, type Prize } from "./Prize";
import { type LobbyRoute, formatNumber, needsHeart } from "./rules";
import { Scene } from "./Scene";
import { sfx, unlockSound } from "./sound";
import { TabBar } from "./TabBar";
import { tabSide } from "./tabs";
import { useAccount } from "./useAccount";
import { useBack } from "./useBack";
import { useKeepFocus } from "./useKeepFocus";
import { useGuide } from "./useGuide";
import { usePlayer } from "./usePlayer";
import { useRanking } from "./useRanking";
import { useRewards } from "./useRewards";
import { useRuns } from "./useRuns";
import { useSocial } from "./useSocial";
import { loadPanels, loadPlay, loadResult, loadSheets, warmUp, whenShown } from "./warmUp";

const PlayScreen = lazy(() => loadPlay().then((m) => ({ default: m.PlayScreen })));
const ResultScreen = lazy(() => loadResult().then((m) => ({ default: m.ResultScreen })));
const LobbyMetaScreen = lazy(() => loadPanels().then((m) => ({ default: m.LobbyMetaScreen })));
const RankingModal = lazy(() => loadSheets().then((m) => ({ default: m.RankingModal })));
const AccountModal = lazy(() => loadSheets().then((m) => ({ default: m.AccountModal })));
const OnboardingModal = lazy(() => loadSheets().then((m) => ({ default: m.OnboardingModal })));

/** 결과를 남에게 보낸다. 화면에 남길 말이 있으면 돌려준다. */
async function share(score: number, maxCombo: number) {
  const text = `말랑에서 ${formatNumber(score)}점, 최대 ${maxCombo}콤보를 냈어요! 같이 뽑아요.`;
  const url = `${window.location.origin}${window.location.pathname}`;
  if (navigator.share) {
    await navigator.share({ title: "말랑", text, url }).catch(() => {});
    return "";
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return "결과를 복사했어요. 원하는 곳에 붙여 넣으세요.";
  } catch {
    return "이 브라우저에서는 공유할 수 없어요.";
  }
}

export default function Game() {
  /** 로비와 결과 화면에 남기는 한 줄. 새로 할 말이 생기면 바뀐다. */
  const [message, setMessage] = useState("");
  /** 메뉴 화면에서 방금 한 일의 결과 */
  const [notice, setNotice] = useState({ id: 0, text: "" });
  const notify = useCallback(
    (text: string) => setNotice((last) => ({ id: last.id + 1, text })),
    [],
  );
  const [prize, setPrize] = useState<(Prize & { id: number }) | null>(null);
  const showPrize = useCallback(
    (next: Prize) => setPrize((last) => ({ ...next, id: (last?.id ?? 0) + 1 })),
    [],
  );
  const hidePrize = useCallback(() => setPrize(null), []);

  const [route, setRoute] = useState<LobbyRoute>("home");
  /** 메뉴 화면이 들어오는 쪽 */
  const [side, setSide] = useState<1 | -1>(1);
  /** 로비로 돌아왔을 때 초점을 둘 단추. 처음 열 때는 없다. */
  const lobbyFocus = useRef<LobbyRoute | null>(null);

  const today = useToday();
  const store = usePlayer(today, setMessage);
  const profile = store.player?.profile ?? null;
  const loading = !profile;
  const hearts = useHearts(profile);
  const buddy = profile?.mainCharacter ?? "puppy";

  const runs = useRuns(store, message, setMessage);
  const { run, finished, phase } = runs;
  const rewards = useRewards({ store, day: today, notify, onPrize: showPrize });
  const { status } = rewards;
  const ranking = useRanking(store.online);
  const account = useAccount(store, () => setMessage("처음부터 새로 시작해요"));
  const social = useSocial(store.online && route === "social", notify);
  const guide = useGuide(() => void runs.start());

  useKeepFocus();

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

  useEffect(() => {
    if (loading) return;
    let left = false;
    void whenShown().then(() => left || warmUp(buddy));
    return () => {
      left = true;
    };
  }, [loading, buddy]);

  const leaveRun = (to: LobbyRoute = run?.match.stage ? "world" : "home") => {
    runs.leave();
    // 월드에서 시작한 판은 월드로 돌아간다
    setRoute(to);
    notify("");
    lobbyFocus.current = "home";
  };
  const quitRun = () => {
    setRoute(run?.match.stage ? "world" : "home");
    notify("");
    lobbyFocus.current = "home";
    void runs.quit();
  };

  const closeMeta = useCallback(() => {
    lobbyFocus.current = route;
    setRoute("home");
  }, [route]);
  const openRoute = (next: LobbyRoute) => {
    notify("");
    setMessage("");
    setPrize(null);
    setSide(tabSide(route, next));
    if (next === "home") closeMeta();
    else setRoute(next);
  };
  useBack(
    phase !== "start" || route !== "home" || ranking.open || account.open || guide.open,
    () => {
      if (ranking.open) ranking.close();
      else if (account.open) account.close();
      else if (guide.open) guide.close();
      // 판이 통째로 사라지지 않게 멈추기만 한다
      else if (phase === "playing") runs.togglePause();
      else if (phase === "ended") leaveRun();
      else closeMeta();
    },
  );

  /** 메뉴 화면에서 판을 연다. 못 열면 그 화면에 이유를 띄운다. */
  const startHere = async (...ask: Parameters<typeof runs.start>) => {
    const why = await runs.start(...ask);
    if (why) notify(why);
  };
  const idle = !loading && !runs.starting && !runs.saving;
  // 하트가 찼으면 모자라다는 말은 지운다
  const said = message === NO_HEARTS && hearts > 0 ? "" : message;
  const drapes = runs.scenes > 0 && <Drapes key={runs.scenes} />;
  const rankingSheet = ranking.open && (
    <Suspense>
      <RankingModal {...ranking.modal} />
    </Suspense>
  );

  if (phase === "playing" && run && profile) {
    return (
      <Suspense fallback={<Scene />}>
        <PlayScreen
          key={run.match.id}
          rush={run.rush}
          buddy={buddy}
          best={profile.bestScore}
          stage={run.match.stage}
          help={run.help}
          rival={run.match.rival?.nickname ?? null}
          onQuit={quitRun}
        />
        {drapes}
      </Suspense>
    );
  }

  if (phase === "ended" && finished && run && profile) {
    const { mode, stage, rival } = run.match;
    const costsHeart = needsHeart(mode, store.online);
    const next = stage && finished.stage?.stars ? Math.min(STAGE_COUNT, stage + 1) : stage;
    return (
      <Suspense fallback={<Scene />}>
        <ResultScreen
          finished={finished}
          profile={profile}
          rival={rival}
          nextStage={next}
          costsHeart={costsHeart}
          canReplay={idle && (!costsHeart || hearts > 0)}
          saving={runs.saving}
          message={said}
          onReplay={() => void runs.start(mode, next, rival?.level)}
          onLobby={() => leaveRun()}
          onCollection={() => leaveRun("collection")}
          onRanking={ranking.show}
          onShare={() =>
            void share(finished.result.score, finished.result.maxCombo).then(
              (text) => text && setMessage(text),
            )
          }
        />
        {drapes}
        {rankingSheet}
      </Suspense>
    );
  }

  /** 받을 보상이 있는 화면 */
  const alerts = status &&
    store.player && {
      daily:
        !status.checkin.claimedToday ||
        status.weekly.missions.some((item) => item.completed && !item.claimed),
      pass: status.pass.tiers.some(
        ({ unlocked, claimed, premium }) =>
          unlocked && (!claimed.free || (status.pass.premium && premium && !claimed.premium)),
      ),
      collection: ANIMALS.some((animal) => canClaimDoll(store.player!.records.dolls, animal)),
    };

  return (
    <>
      {route === "home" ? (
        <LobbyHome
          profile={profile}
          today={today}
          quest={status?.daily ?? null}
          alerts={alerts ?? {}}
          message={said}
          focusOn={lobbyFocus}
          canStart={idle && (!needsHeart("rush", store.online) || hearts > 0)}
          onStart={() => void runs.start()}
          onOpen={openRoute}
          onRanking={ranking.show}
          onHelp={guide.show}
          onAccount={account.show}
        />
      ) : (
        <main
          className="screen meta"
          data-route={route}
          data-side={side}
          onPointerDown={unlockSound}
        >
          <Scene kind={route === "world" ? "yard" : "curtain"} />
          <Suspense>
            <LobbyMetaScreen
              route={route}
              store={store}
              rewards={rewards}
              today={today}
              hearts={hearts}
              social={social}
              notice={notice}
              canStart={idle && hearts > 0}
              onNotify={notify}
              onBack={closeMeta}
              onOpenShop={() => openRoute("shop")}
              onPlayStage={(stage) => void startHere("stage", stage)}
              onStartVersus={(level) => void startHere("versus", null, level)}
            />
          </Suspense>
          <TabBar current={route} alerts={alerts ?? {}} onOpen={openRoute} />
        </main>
      )}
      {prize && <PrizePop key={prize.id} prize={prize} onDone={hidePrize} />}
      {drapes}
      {rankingSheet}
      {account.open && (
        <Suspense>
          <AccountModal {...account.modal} />
        </Suspense>
      )}
      {guide.open && (
        <Suspense>
          <OnboardingModal {...guide.modal} />
        </Suspense>
      )}
    </>
  );
}
