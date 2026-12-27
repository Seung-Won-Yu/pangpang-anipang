import { useEffect, useRef, useState, type RefObject } from "react";
import type { PlayerProfile } from "@shared/player";
import logo640 from "@/assets/logo-640.webp";
import logo960 from "@/assets/logo-960.webp";
import pileTall from "@/assets/machine/pile-tall.webp";
import pileTall780 from "@/assets/machine/pile-tall-780.webp";
import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import { isOnline } from "@/lib/firebaseConfig";
import { Art, type ArtName } from "./ArtIcon";
import { TabBar } from "./TabBar";
import { tileImg } from "./art";
import { ANIMALS, type Animal } from "./engine";
import {
  type LobbyRoute,
  formatNumber,
  levelPercent,
  liveStreak,
  needsHeart,
  shortNumber,
} from "./rules";
import { useBarColor } from "./barColor";
import { useHeartWait, useHearts } from "./clock";
import { isStill } from "./motion";
import { sfx, unlockSound } from "./sound";
import type { RewardStatus } from "./useRewards";
import { doll } from "./wardrobe";
import "./lobby.css";

/** 기록을 불러오는 동안 보여 줄 값 */
const NEWCOMER = {
  nickname: "준비 중",
  level: 1,
  xp: 0,
  stars: 0,
  bestScore: 0,
  mainCharacter: "puppy",
} as const;

interface LobbyHomeProps {
  /** 화면이 열릴 때 초점을 둘 곳. 비어 있으면 옮기지 않는다. */
  focusOn: RefObject<LobbyRoute | null>;
  /** 아직 불러오는 중이면 null */
  profile: PlayerProfile | null;
  today: string;
  quest: RewardStatus["daily"] | null;
  alerts: Partial<Record<LobbyRoute, boolean>>;
  message: string;
  canStart: boolean;
  onStart: () => void;
  onOpen: (route: LobbyRoute) => void;
  onRanking: () => void;
  onHelp: () => void;
  onAccount: () => void;
}

export function LobbyHome(props: LobbyHomeProps) {
  const { profile, quest, alerts } = props;
  const stage = useRef<HTMLElement>(null);
  const hearts = useHearts(profile);
  const playable = hearts > 0 || !profile || !needsHeart("rush", isOnline(profile));
  const { nickname, level, xp, stars, bestScore, mainCharacter } = profile ?? NEWCOMER;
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
            className="me reach"
            data-opens="profile"
            onClick={() => props.onOpen("profile")}
            aria-label={`${nickname}, 레벨 ${level}. 내 정보 열기`}
          >
            <span className="me-face">
              <img {...tileImg[mainCharacter]} sizes="48px" alt="" draggable={false} />
            </span>
            <span className="me-text">
              <strong>{nickname}</strong>
              <span className="bar level" aria-hidden="true">
                <i style={{ transform: `scaleX(${levelPercent(xp) / 100})` }} />
              </span>
            </span>
            <b className="me-level num">Lv.{level}</b>
          </button>
          <button type="button" className="purse reach" onClick={() => props.onOpen("shop")}>
            <Art name="heart" size={36} />
            <b className="num">
              <span className="sr-only">하트 </span>
              {hearts}
            </b>
            <small className="num">
              <span className="sr-only">개, 다음 하트 </span>
              <HeartWait profile={profile} full="가득" />
              <span className="sr-only">. 상점 열기</span>
            </small>
          </button>
          <button
            type="button"
            className="purse reach"
            onClick={() => props.onOpen("shop")}
            aria-label={`별 ${formatNumber(stars)}개. 상점 열기`}
          >
            <Art name="star" size={36} />
            <b className="num">{shortNumber(stars)}</b>
            <i className="plus" />
          </button>
          <button type="button" className="gear reach" onClick={props.onAccount} aria-label="설정">
            <Art name="gear" />
          </button>
        </header>

        <section className="glass">
          <picture>
            <source
              media="(min-width: 900px) and (min-height: 560px), (min-width: 560px) and (max-height: 559px)"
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
          <Claw first={mainCharacter} />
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

        <section className="dock">
          <p className="lobby-say" role="status">
            {props.message}
          </p>
          <button
            type="button"
            className={`quest cushion ${quest?.done ? "done" : ""}`}
            onClick={() => props.onOpen("daily")}
          >
            <Art name="target" size={44} />
            <span className="quest-text">
              <small>오늘의 도전</small>
              <span>
                {!quest || !profile
                  ? "불러오는 중"
                  : quest.done
                    ? `${liveStreak(profile, props.today)}일째 해냈어요`
                    : quest.title}
              </span>
            </span>
            {quest?.done ? (
              <b>완료</b>
            ) : (
              quest && (
                <b className="num" role="img" aria-label={`보상 별 ${quest.rewardStars}개`}>
                  <Art name="star" size={28} />
                  {quest.rewardStars}
                </b>
              )
            )}
          </button>
          <button
            type="button"
            className="btn-primary start"
            data-start
            onClick={props.onStart}
            disabled={!props.canStart}
          >
            <span>
              {playable ? (
                "시작"
              ) : (
                <>
                  하트 <HeartWait profile={profile} full="" />
                </>
              )}
            </span>
            <small className="num">
              {playable
                ? bestScore > 0
                  ? `최고 ${formatNumber(bestScore)}`
                  : "60초 동안 뽑아요"
                : "채워지면 할 수 있어요"}
            </small>
          </button>
        </section>

        <TabBar current="home" alerts={alerts} onOpen={props.onOpen} />
      </div>
    </main>
  );
}

/** 다음 하트까지 남은 시간. 1초마다 이 글자만 다시 그린다. */
function HeartWait({ profile, full }: { profile: PlayerProfile | null; full: string }) {
  return useHeartWait(profile) ?? full;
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
    <button
      type="button"
      className="cushion"
      data-opens={route}
      onClick={onClick}
      aria-label={name}
    >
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
    image.src = doll("claw", next);
    const depth = Math.round(arm.current!.parentElement!.clientHeight * 0.52);
    const move = (from: number, to: number, duration: number, easing: string) =>
      arm.current?.animate(
        [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }],
        { duration: isStill() ? 0 : duration, easing, fill: "forwards" },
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
        <img src={doll("claw", animal)} alt="" width={520} height={650} draggable={false} />
      </span>
    </button>
  );
}
