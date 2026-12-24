import { useEffect, useRef, type PointerEvent, type RefObject } from "react";
import partyImg from "@/assets/party-hero.webp";
import partyPhoneImg from "@/assets/party-hero-960.webp";
import { MAX_HEARTS } from "@/lib/player";
import { tileImg } from "./art";
import type { Animal } from "./engine";
import { Icon, type IconName } from "./icons";
import { type LobbyRoute, formatNumber } from "./rules";
import { Scene } from "./Scene";
import { sfx, unlockSound } from "./sound";
import "./lobby.css";

const menu: { route: Exclude<LobbyRoute, "home" | "profile">; icon: IconName; label: string }[] = [
  { route: "world", icon: "map", label: "월드" },
  { route: "daily", icon: "calendar", label: "출석" },
  { route: "pass", icon: "ticket", label: "패스" },
  { route: "shop", icon: "bag", label: "상점" },
  { route: "social", icon: "people", label: "친구" },
  { route: "collection", icon: "book", label: "도감" },
];

/** 하늘에 떠 있는 블록: 위치(%), 크기, 기울기, 깊이(가까울수록 크게 움직인다) */
const floaters: {
  animal: Animal;
  x: number;
  y: number;
  size: number;
  tilt: number;
  depth: number;
}[] = [
  { animal: "bear", x: 9, y: 30, size: 1, tilt: -16, depth: 1 },
  { animal: "rabbit", x: 90, y: 24, size: 0.86, tilt: 14, depth: 0.8 },
  { animal: "puppy", x: 21, y: 8, size: 0.62, tilt: 10, depth: 0.45 },
  { animal: "chick", x: 80, y: 4, size: 0.56, tilt: -10, depth: 0.4 },
  { animal: "panda", x: 97, y: 58, size: 0.72, tilt: -8, depth: 0.6 },
  { animal: "cat", x: 2, y: 62, size: 0.66, tilt: 12, depth: 0.55 },
];

export interface LobbyHomeProps {
  /** 화면이 열릴 때 초점을 둘 곳. 비어 있으면 옮기지 않는다. */
  focusOn: RefObject<LobbyRoute | null>;
  nickname: string;
  mainCharacter: Animal;
  level: number;
  levelPercent: number;
  hearts: number;
  heartWait: string | null;
  best: number;
  leader: { nickname: string; score: number } | null;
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
  const { nickname, level, hearts, heartWait, best, leader, daily, alerts, loading } = props;
  const stage = useRef<HTMLElement>(null);
  const streak = useRef(0);

  useEffect(() => {
    const route = props.focusOn.current;
    if (!route) return;
    const target = route === "home" ? "[data-start]" : `[data-opens="${route}"]`;
    stage.current!.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
    // 돌아온 순간에만 옮긴다
  }, [props.focusOn]);

  const look = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const { style } = stage.current!;
    style.setProperty("--px", String((event.clientX / window.innerWidth - 0.5) * -2));
    style.setProperty("--py", String((event.clientY / window.innerHeight - 0.5) * -2));
  };

  const pop = (event: PointerEvent<HTMLButtonElement>) => {
    unlockSound();
    streak.current += 1;
    sfx.pop(streak.current, 0);
    const body = event.currentTarget.firstElementChild!;
    body.animate(
      [
        { transform: "scale(1)", opacity: 1 },
        { transform: "scale(1.28)", opacity: 1, offset: 0.12 },
        { transform: "scale(0)", opacity: 0, offset: 0.24 },
        { transform: "scale(0)", opacity: 0, offset: 0.72 },
        { transform: "scale(1.12)", opacity: 1, offset: 0.88 },
        { transform: "scale(1)", opacity: 1 },
      ],
      { duration: 1500, easing: "ease-out" },
    );
  };

  const hug = (event: PointerEvent<HTMLButtonElement>) => {
    unlockSound();
    sfx.special();
    event.currentTarget.firstElementChild!.animate(
      [
        { transform: "scale(1, 1)" },
        { transform: "scale(1.05, 0.92)", offset: 0.18 },
        { transform: "scale(0.97, 1.05) translateY(-5%)", offset: 0.45 },
        { transform: "scale(1.03, 0.97)", offset: 0.75 },
        { transform: "scale(1, 1)" },
      ],
      { duration: 520, easing: "ease-out" },
    );
  };

  return (
    <main ref={stage} className="screen lobby" onPointerMove={look}>
      <Scene />
      <div className="lobby-grid">
        <header className="lobby-top">
          <button
            type="button"
            className="me"
            data-opens="profile"
            onClick={() => props.onOpen("profile")}
          >
            <img {...tileImg[props.mainCharacter]} sizes="40px" alt="" draggable={false} />
            <span className="me-text">
              <strong>{loading ? "준비 중" : nickname || "게스트"}</strong>
              <small>
                <span className="num">레벨 {level}</span>
                <span className="bar level" aria-hidden="true">
                  <i style={{ transform: `scaleX(${props.levelPercent / 100})` }} />
                </span>
              </small>
            </span>
          </button>
          <div className="lobby-tools">
            <button
              type="button"
              className="icon-button"
              onClick={props.onHelp}
              aria-label="게임 방법"
            >
              <Icon name="help" />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={props.onAccount}
              aria-label="계정"
            >
              <Icon name="person" />
            </button>
          </div>
        </header>

        <section className="hero">
          <h1 className="logo">
            ANI PANG <span>PARTY</span>
          </h1>
          <div className="hero-stage">
            {floaters.map((item, index) => (
              <button
                type="button"
                key={item.animal}
                className="floater"
                tabIndex={-1}
                aria-hidden="true"
                onPointerDown={pop}
                style={
                  {
                    left: `${item.x}%`,
                    top: `${item.y}%`,
                    "--size": item.size,
                    "--tilt": `${item.tilt}deg`,
                    "--depth": item.depth,
                    "--wait": `${index * -1.3}s`,
                  } as React.CSSProperties
                }
              >
                <span>
                  <img {...tileImg[item.animal]} sizes="96px" alt="" draggable={false} />
                </span>
              </button>
            ))}
            <button type="button" className="mascots" onPointerDown={hug} aria-label="동물 친구들">
              <img
                src={partyImg}
                srcSet={`${partyPhoneImg} 960w, ${partyImg} 1323w`}
                sizes="(min-width: 900px) 620px, 88vw"
                width={1323}
                height={1044}
                alt=""
                draggable={false}
                fetchPriority="high"
              />
            </button>
          </div>
        </section>

        <section className="dock">
          <div className="dock-lines">
            <button type="button" className="line" onClick={() => props.onOpen("daily")}>
              <span className={`line-icon ${daily.done ? "done" : ""}`}>
                <Icon name="star" size={18} />
              </span>
              <span className="line-text">
                {daily.done ? `오늘 도전 완료, ${daily.streak}일째` : `오늘은 ${daily.title}`}
              </span>
              <b className="num">{daily.done ? "내일 또 만나요" : `별 ${daily.stars}`}</b>
            </button>
            <button type="button" className="line" onClick={props.onRanking}>
              <span className="line-icon">
                <Icon name="trophy" size={18} />
              </span>
              <span className="line-text">
                {best > 0 ? `내 최고 ${formatNumber(best)}` : "아직 기록이 없어요"}
              </span>
              <b className="num">{leader ? `1위 ${formatNumber(leader.score)}` : "랭킹"}</b>
            </button>
          </div>

          <button
            type="button"
            className="btn-primary start"
            data-start
            onClick={props.onStart}
            disabled={!props.canStart}
          >
            {hearts > 0 || loading ? "게임 시작" : `하트 채우는 중 ${heartWait ?? ""}`}
          </button>
          <p className="hearts" aria-label={`하트 ${hearts}개`}>
            <span className="heart-row" aria-hidden="true">
              {Array.from({ length: MAX_HEARTS }, (_, i) => (
                <i key={i} className={i < hearts ? "on" : ""}>
                  <Icon name="heart" size={16} />
                </i>
              ))}
            </span>
            <span className="num">
              {props.message || (heartWait ? `다음 하트 ${heartWait}` : "하트가 가득해요")}
            </span>
          </p>

          <nav className="menu" aria-label="로비 메뉴">
            {menu.map((item) => (
              <button
                type="button"
                key={item.route}
                data-opens={item.route}
                onClick={() => props.onOpen(item.route)}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {alerts[item.route] && <i className="dot" aria-label="받을 보상 있음" />}
              </button>
            ))}
          </nav>
        </section>
      </div>
    </main>
  );
}
