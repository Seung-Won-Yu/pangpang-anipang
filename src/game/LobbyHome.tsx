import { useEffect, useRef, useState, type RefObject } from "react";
import logo640 from "@/assets/logo-640.webp";
import logo960 from "@/assets/logo-960.webp";
import pileTall from "@/assets/machine/pile-tall.webp";
import pileTall780 from "@/assets/machine/pile-tall-780.webp";
import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import { Art, type ArtName } from "./ArtIcon";
import { TabBar } from "./TabBar";
import { clawImg, joyImg, tileImg } from "./art";
import { ANIMALS, type Animal } from "./engine";
import { type LobbyRoute, formatNumber, shortNumber } from "./rules";
import { useBarColor } from "./barColor";
import { sfx, unlockSound } from "./sound";
import "./lobby.css";

interface LobbyHomeProps {
  /** 화면이 열릴 때 초점을 둘 곳. 비어 있으면 옮기지 않는다. */
  focusOn: RefObject<LobbyRoute | null>;
  nickname: string;
  mainCharacter: Animal;
  level: number;
  levelPercent: number;
  hearts: number;
  heartWait: string | null;
  stars: number;
  best: number;
  daily: { title: string; done: boolean; stars: number; streak: number };
  alerts: Partial<Record<LobbyRoute, boolean>>;
  message: string;
  loading: boolean;
  canStart: boolean;
  onStart: () => void;
  onOpen: (route: LobbyRoute) => void;
  onRanking: () => void;
  onHelp: () => void;
  onAccount: () => void;
}

export function LobbyHome(props: LobbyHomeProps) {
  const { nickname, level, hearts, heartWait, stars, best, daily, alerts, loading } = props;
  const stage = useRef<HTMLElement>(null);
  useBarColor("curtain");

  useEffect(() => {
    const route = props.focusOn.current;
    if (!route) return;
    const target = route === "home" ? "[data-start]" : `[data-opens="${route}"]`;
    stage.current!.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
    // 돌아온 순간에만 옮긴다
  }, [props.focusOn]);

  return (
    <main ref={stage} className="screen lobby">
      <div className="lobby-grid">
        <header className="lobby-top">
          <button
            type="button"
            className="me"
            data-opens="profile"
            onClick={() => props.onOpen("profile")}
          >
            <span className="me-face">
              <img {...tileImg[props.mainCharacter]} sizes="48px" alt="" draggable={false} />
            </span>
            <span className="me-text">
              <strong>{loading ? "준비 중" : nickname || "게스트"}</strong>
              <span className="bar level" aria-hidden="true">
                <i style={{ transform: `scaleX(${props.levelPercent / 100})` }} />
              </span>
            </span>
            <b className="me-level num" aria-label={`레벨 ${level}`}>
              {level}
            </b>
          </button>
          <button
            type="button"
            className="purse"
            onClick={() => props.onOpen("shop")}
            aria-label={`하트 ${hearts}개, ${heartWait ? `다음 하트 ${heartWait}` : "가득"}. 상점 열기`}
          >
            <Art name="heart" size={36} />
            <b className="num">{hearts}</b>
            <small className="num">{heartWait ?? "가득"}</small>
          </button>
          <button
            type="button"
            className="purse"
            onClick={() => props.onOpen("shop")}
            aria-label={`별 ${formatNumber(stars)}개. 상점 열기`}
          >
            <Art name="star" size={36} />
            <b className="num">{shortNumber(stars)}</b>
            <i className="plus" />
          </button>
          <button type="button" className="gear" onClick={props.onAccount} aria-label="계정과 설정">
            <Art name="gear" />
          </button>
        </header>

        <section className="glass">
          <picture>
            <source
              media="(min-width: 900px) and (min-height: 560px), (min-width: 640px) and (max-height: 559px)"
              srcSet={`${pileWide1440} 1440w, ${pileWide} 2200w`}
              sizes="100vw"
            />
            <img
              className="pile"
              src={pileTall780}
              srcSet={`${pileTall780} 780w, ${pileTall} 1170w`}
              sizes="100vw"
              alt=""
              draggable={false}
              fetchPriority="high"
            />
          </picture>
          <Claw first={props.mainCharacter} />
          <h1 className="logo">
            <img
              src={logo640}
              srcSet={`${logo640} 640w, ${logo960} 960w`}
              sizes="(min-width: 640px) 34vw, 60vw"
              width={960}
              height={625}
              alt="말랑"
              draggable={false}
            />
          </h1>
          <nav className="menu rail" aria-label="보상">
            <RailButton
              art="calendar"
              label="출석"
              route="daily"
              alert={alerts.daily}
              onClick={() => props.onOpen("daily")}
            />
            <RailButton
              art="ticket"
              label="패스"
              route="pass"
              alert={alerts.pass}
              onClick={() => props.onOpen("pass")}
            />
          </nav>
          <nav className="menu rail right" aria-label="기록과 안내">
            <RailButton art="trophy" label="랭킹" onClick={props.onRanking} />
            <RailButton art="help" label="방법" name="게임 방법" onClick={props.onHelp} />
          </nav>
        </section>

        <section className="dock shelf">
          <p className="lobby-say" role="status">
            {props.message}
          </p>
          <button
            type="button"
            className={`quest ${daily.done ? "done" : ""}`}
            onClick={() => props.onOpen("daily")}
          >
            <Art name="target" size={44} />
            <span className="quest-text">
              <small>오늘의 도전</small>
              <span>{daily.done ? `${daily.streak}일째 해냈어요` : daily.title}</span>
            </span>
            {daily.done ? (
              <b>완료</b>
            ) : (
              <b className="num" aria-label={`보상 별 ${daily.stars}개`}>
                <Art name="star" size={28} />
                {daily.stars}
              </b>
            )}
          </button>
          <button
            type="button"
            className="btn-primary start"
            data-start
            onClick={props.onStart}
            disabled={!props.canStart}
          >
            <span>{hearts > 0 || loading ? "시작" : `하트 ${heartWait ?? ""}`}</span>
            <small className="num">
              {hearts > 0 || loading
                ? best > 0
                  ? `최고 ${formatNumber(best)}`
                  : "60초 동안 뽑아요"
                : "채워지면 할 수 있어요"}
            </small>
          </button>
          <div className="chute" aria-hidden="true">
            <img src={joyImg[props.mainCharacter]} alt="" loading="lazy" draggable={false} />
          </div>
        </section>

        <TabBar current="home" onOpen={props.onOpen} />
      </div>
    </main>
  );
}

function RailButton({
  art,
  label,
  name,
  route,
  alert,
  onClick,
}: {
  art: ArtName;
  label: string;
  /** 짧은 글자만으로 뜻이 모자랄 때 읽어 줄 이름 */
  name?: string;
  route?: LobbyRoute;
  alert?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" data-opens={route} onClick={onClick} aria-label={name}>
      <Art name={art} size={52} />
      <span>{label}</span>
      {alert && <i className="dot" role="img" aria-label="받을 보상 있음" />}
    </button>
  );
}

/** 인형을 매단 집게. 누르면 더미로 내려가 다른 인형을 집어 올린다. */
function Claw({ first }: { first: Animal }) {
  const [picked, setPicked] = useState<Animal | null>(null);
  const arm = useRef<HTMLSpanElement>(null);
  const busy = useRef(false);
  const animal = picked ?? first;

  const grab = async () => {
    if (busy.current) return;
    busy.current = true;
    unlockSound();
    sfx.swap();
    const next = ANIMALS[(ANIMALS.indexOf(animal) + 1) % ANIMALS.length];
    const image = new Image();
    image.src = clawImg[next];
    const depth = Math.round(arm.current!.parentElement!.clientHeight * 0.52);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = (from: number, to: number, duration: number, easing: string) =>
      arm.current?.animate(
        [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }],
        { duration: calm ? 0 : duration, easing, fill: "forwards" },
      ).finished;
    try {
      await move(0, depth, 620, "cubic-bezier(0.5, 0, 0.7, 1)");
      await image.decode().catch(() => {});
      sfx.land();
      setPicked(next);
      await move(depth, 0, 900, "cubic-bezier(0.3, 0, 0.3, 1)");
      sfx.special();
    } catch {
      // 내려가는 중에 화면을 떠났다
    }
    busy.current = false;
  };

  return (
    <button
      type="button"
      className="lobby-claw"
      onClick={() => void grab()}
      aria-label="인형 집어 보기"
    >
      <span ref={arm}>
        <img src={clawImg[animal]} alt="" width={520} height={650} draggable={false} />
      </span>
    </button>
  );
}
