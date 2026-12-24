import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import blueButton from "@/assets/button/blue.webp";
import greenButton from "@/assets/button/green.webp";
import redButton from "@/assets/button/red.webp";
import yellowButton from "@/assets/button/yellow.webp";
import { bodyImg, joyImg, sadImg } from "./art";
import { Board } from "./Board";
import type { Animal } from "./engine";
import { stageGoals } from "./goals";
import { Icon, type IconName } from "./icons";
import type { Rush } from "./rush";
import {
  type BoosterKey,
  FEVER_TRIGGER_COMBO,
  MAX_ACTIVE_PANG_BOMBS,
  formatNumber,
  josa,
} from "./rules";
import { Scene } from "./Scene";
import { isSoundOn, setSound, sfx, unlockSound } from "./sound";
import { useHud } from "./useHud";
import "./play.css";

const boosters: { key: BoosterKey; icon: IconName; label: string; push: string }[] = [
  { key: "hint", icon: "bulb", label: "힌트", push: yellowButton },
  { key: "shuffle", icon: "shuffle", label: "섞기", push: blueButton },
  { key: "timePlus", icon: "clock", label: "3초 더", push: greenButton },
  { key: "hammer", icon: "hammer", label: "해머", push: redButton },
];

/** 판이 진행되는 화면. 구간마다 필요한 값만 구독해서 보드와 따로 다시 그린다. */
export const PlayScreen = memo(function PlayScreen({
  rush,
  specialsUnlocked,
  best,
  stage,
  rival,
  buddy,
  onQuit,
}: {
  rush: Rush;
  specialsUnlocked: boolean;
  buddy: Animal;
  best: number;
  /** 도전 중인 월드 스테이지 */
  stage: number | null;
  /** 대전 상대의 이름 */
  rival: string | null;
  onQuit: () => void;
}) {
  const fever = useHud(rush, (hud) => hud.fever);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) rush.pause();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (rush.hud.paused) rush.resume();
      else rush.pause();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("keydown", key);
    const off = rush.subscribeFx((fx) => {
      if (fx.type === "count") sfx.count();
      if (fx.type === "go") sfx.go();
      if (fx.type === "warn") sfx.warn();
      if (fx.type === "timeup") sfx.end();
      if (fx.type === "smash") sfx.smash();
      if (fx.type === "mark") sfx.record();
      if (fx.type === "lead" && fx.ahead) sfx.reward();
      if (fx.type === "time" && fx.lucky) sfx.special();
    });
    rush.start();
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("keydown", key);
      off();
    };
  }, [rush]);

  return (
    <main className={`screen play ${fever ? "is-fever" : ""}`}>
      <Scene kind="body" />
      <div className="fever-sky" aria-hidden="true" />
      <div className="play-grid">
        <header className="play-top">
          <button
            type="button"
            className="icon-button"
            onClick={() => (rush.hud.paused ? rush.resume() : rush.pause())}
            aria-label="잠시 멈춤"
          >
            <Icon name="pause" />
          </button>
          <div className="display">
            <Clock rush={rush} />
            <Score rush={rush} best={best} stage={stage} rival={rival} />
          </div>
          <SoundButton />
        </header>
        <ComboRow rush={rush} />
        <div className="play-board">
          <Buddy rush={rush} animal={buddy} />
          <Board rush={rush} />
          <Announcer rush={rush} rival={rival} />
          <PauseSheet rush={rush} back={stage ? "월드" : "로비"} onQuit={onQuit} />
        </div>
        <footer className="play-foot">
          <MissionLine rush={rush} />
          <Boosters rush={rush} />
          {specialsUnlocked && <PangGauge rush={rush} />}
        </footer>
      </div>
    </main>
  );
});

function SoundButton() {
  const [on, setOn] = useState(isSoundOn);
  return (
    <button
      type="button"
      className="icon-button"
      aria-pressed={on}
      aria-label={on ? "소리 끄기" : "소리 켜기"}
      onClick={() => {
        setSound(!on);
        setOn(!on);
        unlockSound();
        if (!on) sfx.go();
      }}
    >
      <Icon name={on ? "soundOn" : "soundOff"} />
    </button>
  );
}

/** 목표 값까지 짧게 굴러 올라가는 숫자. */
export function RollingNumber({
  value,
  ms = 240,
  from = 0,
}: {
  value: number;
  ms?: number;
  from?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from);
  useEffect(() => {
    const from = shown.current;
    if (from === value) {
      ref.current!.textContent = formatNumber(value);
      return;
    }
    const begin = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - begin) / ms));
      shown.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      if (ref.current) ref.current.textContent = formatNumber(shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <span ref={ref} />;
}

function Score({
  rush,
  best,
  stage,
  rival,
}: {
  rush: Rush;
  best: number;
  stage: number | null;
  rival: string | null;
}) {
  const score = useHud(rush, (hud) => hud.score);
  const gap = useHud(rush, (hud) => hud.paceGap);
  const waiting = useHud(rush, (hud) => hud.phase === "ready");
  const goals = stage ? stageGoals(stage) : [];
  const next = goals.findIndex((goal) => score < goal);
  const ready = stage
    ? `스테이지 ${stage}, 목표 ${formatNumber(goals[0])}점`
    : rival
      ? `${josa(rival, "과", "와")} 대전`
      : rush.perk.note;
  return (
    <div className="play-score">
      <strong
        className={`num ${best > 0 && score > best ? "record" : ""}`}
        aria-label={`점수 ${formatNumber(score)}`}
      >
        <RollingNumber value={score} />
      </strong>
      {waiting ? (
        ready && <small className="num">{ready}</small>
      ) : stage ? (
        <small className={`num ${next === 0 ? "" : "ahead"}`}>
          {next < 0
            ? "별 3개를 다 땄어요"
            : `${next ? `별 ${next + 1}개` : "통과"}까지 ${formatNumber(goals[next] - score)}`}
        </small>
      ) : (
        gap !== null && (
          <small className={`num ${gap >= 0 ? "ahead" : "behind"}`}>
            {rival ?? "내 최고"}보다 {gap >= 0 ? "+" : "−"}
            {formatNumber(Math.abs(gap))}
          </small>
        )
      )}
    </div>
  );
}

/** 기계 위에 올라앉아 판의 흐름에 반응하는 대표 동물. */
function Buddy({ rush, animal }: { rush: Rush; animal: Animal }) {
  const ref = useRef<HTMLDivElement>(null);
  const fever = useHud(rush, (hud) => hud.fever);
  const [mood, setMood] = useState<"calm" | "joy" | "sad">("calm");
  useEffect(() => {
    let timer = 0;
    const feel = (next: "joy" | "sad", ms: number) => {
      window.clearTimeout(timer);
      setMood(next);
      timer = window.setTimeout(() => setMood("calm"), ms);
    };
    const act = (frames: Keyframe[], duration: number) =>
      ref.current?.animate(frames, { duration, easing: "ease-out" });
    const off = rush.subscribeFx((fx) => {
      if (fx.type === "pop") {
        if (fx.combo >= 3 || fx.power > 0) feel("joy", 1100);
        const high = Math.min(20, 6 + fx.combo * 0.8 + fx.power * 4);
        const spin = fx.power >= 2 ? 14 : fx.combo % 2 ? 6 : -6;
        act(
          [
            { transform: "none" },
            { transform: "scale(1.07, 0.9)", offset: 0.14 },
            {
              transform: `translateY(-${high}%) rotate(${spin}deg) scale(0.97, 1.05)`,
              offset: 0.48,
            },
            { transform: "scale(1.05, 0.94)", offset: 0.84 },
            { transform: "none" },
          ],
          380,
        );
      }
      if (fx.type === "miss") feel("sad", 700);
      if (fx.type === "timeup") feel("sad", 900);
      if (fx.type === "lastpang" || fx.type === "mark") feel("joy", 1600);
      if ((fx.type === "time" && fx.lucky) || fx.type === "mark")
        act(
          [
            { transform: "none" },
            { transform: "translateY(-22%) rotate(-10deg)", offset: 0.3 },
            { transform: "translateY(-18%) rotate(10deg)", offset: 0.6 },
            { transform: "none" },
          ],
          640,
        );
      if (fx.type === "miss")
        act(
          [0, -7, 6, -4, 0].map((x) => ({ transform: `translateX(${x}%) translateY(6%)` })),
          300,
        );
      if (fx.type === "warn")
        act(
          [{ transform: "none" }, { transform: "scale(1.06, 1.06)" }, { transform: "none" }],
          260,
        );
      if (fx.type === "timeup")
        act([{ transform: "none" }, { transform: "translateY(16%)" }, { transform: "none" }], 700);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [rush]);
  return (
    <div className={`buddy ${fever ? "dance" : ""}`} aria-hidden="true">
      <div ref={ref} data-mood={fever ? "joy" : mood}>
        <img src={bodyImg[animal]} alt="" draggable={false} />
        <img src={joyImg[animal]} alt="" draggable={false} />
        <img src={sadImg[animal]} alt="" draggable={false} />
      </div>
    </div>
  );
}

/** 남은 시간만큼 줄어드는 막대. 줄어드는 움직임은 브라우저 합성 단계에 맡긴다. */
function DrainBar({
  rush,
  until,
  span,
  className,
}: {
  rush: Rush;
  until: number;
  span: number;
  className: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const paused = useHud(rush, (hud) => hud.paused);
  useLayoutEffect(() => {
    const left = until - rush.time();
    if (left <= 0) return;
    const now = Math.min(1, left / span);
    const run = ref.current!.animate(
      [{ transform: `scaleX(${now})` }, { transform: "scaleX(0)" }],
      {
        duration: left * (now < 1 ? 1 : span / left),
        delay: Math.max(0, left - span),
        fill: "both",
      },
    );
    if (paused) run.pause();
    return () => run.cancel();
  }, [rush, until, span, paused]);
  return (
    <div className={`bar ${className}`} aria-hidden="true">
      <i ref={ref} style={{ transform: "scaleX(0)" }} />
    </div>
  );
}

/** 남은 시간. 보드를 두른 전구와 같은 수를 숫자로 보여 준다. */
function Clock({ rush }: { rush: Rush }) {
  const timeLeft = useHud(rush, (hud) => hud.timeLeft);
  const hurry = useHud(rush, (hud) => hud.phase !== "ready" && hud.timeLeft <= 10);
  return (
    <div className={`play-time ${hurry ? "hurry" : ""}`} role="timer" aria-label={`${timeLeft}초`}>
      <span className="num" key={hurry ? timeLeft : "calm"}>
        {timeLeft}
      </span>
    </div>
  );
}

function ComboRow({ rush }: { rush: Rush }) {
  const combo = useHud(rush, (hud) => hud.combo);
  const until = useHud(rush, (hud) => hud.comboUntil);
  const span = useHud(rush, (hud) => hud.comboSpan);
  const charge = useHud(rush, (hud) => hud.feverCharge);
  const fever = useHud(rush, (hud) => hud.fever);
  const feverUntil = useHud(rush, (hud) => hud.feverUntil);
  return (
    <div className="play-combo">
      <div className={`combo ${combo >= 2 ? "on" : ""}`}>
        <span className="combo-text" key={combo}>
          <b className="num">{combo}</b> 콤보
        </span>
        <DrainBar rush={rush} until={until} span={span} className="combo-left" />
      </div>
      <div className={`fever-meter ${fever ? "on" : ""}`}>
        <span>피버</span>
        {fever ? (
          <DrainBar
            rush={rush}
            until={feverUntil}
            span={rush.perk.feverMs}
            className="fever-left"
          />
        ) : (
          <div
            className="pips"
            aria-label={`피버까지 ${Math.ceil((FEVER_TRIGGER_COMBO - charge) / rush.perk.feverCharge)}콤보`}
          >
            {Array.from({ length: FEVER_TRIGGER_COMBO }, (_, i) => (
              <i key={i} className={i < charge ? "on" : ""} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MissionLine({ rush }: { rush: Rush }) {
  const value = useHud(rush, (hud) => Math.min(rush.mission.goal, hud.missionValue));
  const done = useHud(rush, (hud) => hud.missionDone);
  return (
    <div className={`play-mission ${done ? "done" : ""}`}>
      <span>{rush.mission.title}</span>
      <b className="num">
        {done ? `+${formatNumber(rush.mission.bonus)}` : `${value}/${rush.mission.goal}`}
      </b>
    </div>
  );
}

function PangGauge({ rush }: { rush: Rush }) {
  const gauge = useHud(rush, (hud) => hud.pangGauge);
  const bombs = useHud(rush, (hud) => hud.bombs);
  return (
    <div className="play-pang">
      <span>팡이</span>
      <div className="bar pang" aria-hidden="true">
        <i style={{ transform: `scaleX(${Math.min(1, gauge / 100)})` }} />
      </div>
      <b className="num">
        {bombs}/{MAX_ACTIVE_PANG_BOMBS}
      </b>
    </div>
  );
}

function Boosters({ rush }: { rush: Rush }) {
  const left = useHud(rush, (hud) => hud.boosters);
  const open = useHud(rush, (hud) => hud.phase === "play");
  const aiming = useHud(rush, (hud) => hud.aiming);
  // 해머는 공짜로 주지 않으므로 가진 판에만 보인다
  const [shown] = useState(() => boosters.filter(({ key }) => rush.hud.boosters[key] > 0));
  return (
    <div className={`play-boosters ${shown.length > 3 ? "four" : ""}`}>
      {shown.map(({ key, icon, label, push }) => (
        <button
          type="button"
          key={key}
          disabled={!open || left[key] <= 0}
          onClick={() => rush.boost(key)}
          aria-label={`${label}, ${left[key]}개 남음`}
          aria-pressed={key === "hammer" ? aiming : undefined}
        >
          <span className={`push ${key}`} style={{ backgroundImage: `url(${push})` }}>
            <Icon name={icon} size={26} />
          </span>
          <span>{label}</span>
          <em className="num">{left[key]}</em>
        </button>
      ))}
    </div>
  );
}

type Notice = { id: number; text: string; tone: "count" | "fever" | "goal" | "last" | "note" };

/** 보드 한가운데에 잠깐 떴다 사라지는 말. 입력은 가리지 않는다. */
function Announcer({ rush, rival }: { rush: Rush; rival: string | null }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    let id = 0;
    let timer = 0;
    const say = (text: string, tone: Notice["tone"], ms: number) => {
      window.clearTimeout(timer);
      setNotice({ id: ++id, text, tone });
      timer = window.setTimeout(() => setNotice(null), ms);
    };
    const off = rush.subscribeFx((fx) => {
      if (fx.type === "count") say(fx.count > 1 ? String(fx.count) : "준비", "count", 900);
      if (fx.type === "go") say("시작!", "count", 620);
      if (fx.type === "fever" && fx.on) say("피버!", "fever", 900);
      if (fx.type === "warn" && fx.left === 10) say("10초 남았어요", "note", 1000);
      if (fx.type === "mission") say("미션 완료", "note", 1000);
      if (fx.type === "shuffle" && fx.auto) say("블록을 섞었어요", "note", 900);
      if (fx.type === "time")
        say(fx.lucky ? `행운의 +${fx.added}초` : `+${fx.added}초`, "note", 800);
      if (fx.type === "smash") setNotice(null);
      if (fx.type === "aim") say("깰 블록을 누르세요", "note", 1300);
      if (fx.type === "fuse") say("합체 팡!", "fever", 800);
      if (fx.type === "mark") say(fx.text, "goal", 1200);
      if (fx.type === "lead")
        say(fx.ahead ? "역전!" : `${rival}에게 따라잡혔어요`, fx.ahead ? "goal" : "note", 1000);
      if (fx.type === "timeup") say("시간 끝!", "count", 1200);
      if (fx.type === "lastpang") say(`마지막 팡 +${formatNumber(fx.bonus)}`, "last", 1500);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [rush, rival]);
  return (
    <div className="announcer" aria-live="polite">
      {notice && (
        <strong key={notice.id} className={notice.tone}>
          {notice.text}
        </strong>
      )}
    </div>
  );
}

const BEHIND = ".board-frame, .play-foot";

function PauseSheet({ rush, back, onQuit }: { rush: Rush; back: string; onQuit: () => void }) {
  const paused = useHud(rush, (hud) => hud.paused);
  const resuming = useHud(rush, (hud) => hud.resuming);
  const sheet = useRef<HTMLDivElement>(null);
  // 멈춘 동안 뒤에 있는 보드와 도움 아이템은 키보드로도 닿지 않게 한다
  useEffect(() => {
    if (!paused) return;
    const behind = [...sheet.current!.closest(".play-grid")!.querySelectorAll<HTMLElement>(BEHIND)];
    for (const node of behind) node.inert = true;
    return () => {
      for (const node of behind) node.inert = false;
      behind[0]?.querySelector<HTMLElement>(".game-board")?.focus({ preventScroll: true });
    };
  }, [paused]);
  if (!paused) return null;
  return (
    <div ref={sheet} className="pause-sheet" role="dialog" aria-label="잠시 멈춤">
      {resuming ? (
        <strong className="pause-ready">준비</strong>
      ) : (
        <>
          <strong>잠시 멈췄어요</strong>
          <button type="button" className="btn-primary" autoFocus onClick={() => rush.resume()}>
            계속하기
          </button>
          <button type="button" className="btn-quiet" onClick={onQuit}>
            그만하고 {back}로
          </button>
        </>
      )}
    </div>
  );
}
