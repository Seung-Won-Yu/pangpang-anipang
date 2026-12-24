import { useEffect, useRef, useState, type RefObject } from "react";
import pileTall from "@/assets/machine/pile-tall.webp";
import pileTall780 from "@/assets/machine/pile-tall-780.webp";
import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import { MAX_HEARTS } from "@/lib/player";
import { clawImg, tileImg } from "./art";
import { ANIMALS, type Animal } from "./engine";
import { Icon, type IconName } from "./icons";
import { type LobbyRoute, formatNumber } from "./rules";
import { useBarColor } from "./barColor";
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

interface LobbyHomeProps {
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
  useBarColor("sign");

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
        <h1 className="sign">
          <span>말랑뽑기</span>
        </h1>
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
              aria-label="계정과 설정"
            >
              <Icon name="person" />
            </button>
          </div>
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
        </section>

        <section className="dock shelf">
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
