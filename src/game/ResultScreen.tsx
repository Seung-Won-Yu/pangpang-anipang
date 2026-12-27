import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { characterName } from "@shared/characters";
import { dollRate } from "@shared/dolls";
import { MAX_HEARTS, type PlayerProfile } from "@shared/player";
import { XP_PER_LEVEL } from "@shared/runs";
import { STAGE_STAR_REWARD, stageGoals } from "@shared/stages";
import type { Rival } from "@shared/versus";
import { Art } from "./ArtIcon";
import { tileImg } from "./art";
import { Burst } from "./burst";
import { useHeartWait, useHearts } from "./clock";
import { ANIMALS } from "./engine";
import { Fact, RollingNumber } from "./numbers";
import { formatNumber, josa, levelPercent } from "./rules";
import { PrizePop } from "./Prize";
import { Scene } from "./Scene";
import { sfx } from "./sound";
import type { Finished } from "./useRuns";
import { doll } from "./wardrobe";

export function ResultScreen({
  finished: { result, previousBest, stage, saved },
  profile,
  rival,
  nextStage,
  costsHeart,
  canReplay,
  saving,
  message,
  onReplay,
  onLobby,
  onCollection,
  onRanking,
  onShare,
}: {
  finished: Finished;
  profile: PlayerProfile;
  /** 대전 상대 */
  rival: Rival | null;
  /** 이어서 할 스테이지. 통과하면 다음 스테이지가 된다. */
  nextStage: number | null;
  /** 다시 할 때 하트가 드는 판인지 */
  costsHeart: boolean;
  canReplay: boolean;
  saving: boolean;
  message: string;
  onReplay: () => void;
  onLobby: () => void;
  onCollection: () => void;
  onRanking: () => void;
  onShare: () => void;
}) {
  const { mainCharacter } = profile;
  const hearts = useHearts(profile);
  const outcome = saved?.outcome;
  const { score, maxCombo, feverCount, stats } = result;
  const record = !stage && score > previousBest;
  const won = Boolean(rival) && score > 0 && score >= rival!.score;
  const newStars = stage ? Math.max(0, stage.stars - stage.before) : 0;
  const cheer = score > 0 && (record || newStars > 0 || won);
  // 마지막까지 밀던 손가락이 버튼을 누르지 않게 잠깐 기다린다
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setArmed(true), 420);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (cheer) sfx.record();
  }, [cheer]);

  // 점수가 다 올라간 다음 막대가 차오르고, 레벨이 올랐으면 다 찬 뒤에 알린다
  const leveledUp = Boolean(saved?.leveledUp);
  const [growth, setGrowth] = useState<"before" | "filling" | "after">("before");
  const [rose, setRose] = useState(false);
  const calm = useCallback(() => setRose(false), []);
  useEffect(() => {
    const fill = window.setTimeout(() => setGrowth("filling"), 600);
    const rise = window.setTimeout(() => {
      setGrowth("after");
      if (!leveledUp) return;
      setRose(true);
      sfx.reward();
    }, 1400);
    return () => {
      window.clearTimeout(fill);
      window.clearTimeout(rise);
    };
  }, [leveledUp]);
  const levelShown = leveledUp && growth !== "after" ? profile.level - 1 : profile.level;
  const levelFill =
    growth === "before"
      ? levelPercent(Math.max(0, profile.xp - (outcome?.xp ?? 0)))
      : leveledUp && growth === "filling"
        ? 100
        : levelPercent(profile.xp);

  // 신기록·통과·승리 축포
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!cheer) return;
    const burst = new Burst(canvas.current!, canvas.current!);
    const timers = [0, 260, 520, 860].map((wait, wave) =>
      window.setTimeout(() => {
        burst.pop(
          Array.from({ length: 5 }, (_, i) => ({
            r: 1 + ((i * 2 + wave) % 4),
            c: (i * 1.5 + wave * 0.8) % 7,
            animal: ANIMALS[(i + wave) % ANIMALS.length],
            special: "none" as const,
            delay: i * 45,
          })),
          true,
        );
      }, wait),
    );
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      burst.stop();
    };
  }, [cheer]);

  const title = rival
    ? won
      ? "대전에서 이겼어요!"
      : score >= rival.score * 0.8
        ? "아깝게 졌어요"
        : "이번에는 졌어요"
    : stage
      ? stage.stars > 0
        ? `스테이지 ${stage.stage} 통과!`
        : `스테이지 ${stage.stage}, 조금만 더!`
      : score <= 0
        ? "한 번 더 해 볼까요?"
        : record
          ? "최고 기록이에요!"
          : "60초 끝!";
  const caught = ANIMALS.reduce((sum, animal) => sum + stats.haul[animal], 0);
  const gap = previousBest - score;
  const nextGoal = stage && stageGoals(stage.stage)[stage.stars];
  const signed = (value: number) => `${value < 0 ? "−" : "+"}${Math.abs(value)}`;
  const notes = [
    outcome?.stage?.help && "다음 판에는 캡슐 하나를 더 넣어 드릴게요",
    newStars > 0 && `새로 딴 별 보상으로 별 +${newStars * STAGE_STAR_REWARD}`,
    outcome?.versus &&
      `대전 보상 RP ${signed(outcome.versus.rpDelta)}, 별 ${signed(outcome.versus.stars)}`,
    saved?.openedClaw && "이제 모든 판에 집게와 보너스 인형이 나와요",
    outcome?.dailyCompleted &&
      `오늘 도전 완료, ${profile.streak}일째${outcome.streakGift ? "라 해머도 받았어요" : "예요"}`,
  ].filter(Boolean) as string[];
  const opened = outcome?.opened ?? [];
  const gathered = outcome?.gathered ?? [];
  const guest = opened[0] ?? gathered[0];

  // 이기거나 통과하면 웃고, 아깝게 놓치면 풀이 죽는다
  const missed = (rival && !won) || (stage !== null && stage.stars === 0);
  const face = missed ? "sad" : score > 0 ? "joy" : "body";

  // 잘한 판에는 다른 인형들도 모여든다. 아깝게 놓친 판에는 혼자 앉아 있다
  const friends = face === "joy" ? ANIMALS.filter((it) => it !== mainCharacter).slice(0, 4) : [];

  const again = !stage
    ? "한 판 더"
    : nextStage && nextStage > stage.stage
      ? `스테이지 ${nextStage} 도전`
      : "다시 도전";

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current!.focus({ preventScroll: true }), []);

  return (
    <main
      className={`screen result ${record && score > 0 ? "record" : ""} ${cheer ? "cheer" : ""}`}
      data-armed={armed}
    >
      <Scene />
      <div className="result-grid">
        <section className="result-hero">
          <canvas ref={canvas} className="confetti" aria-hidden="true" />
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {stage && (
            <div className="result-stars" role="img" aria-label={`별 ${stage.stars}개`}>
              {[1, 2, 3].map((n) => (
                <i
                  key={n}
                  className={n <= stage.stars ? "on" : ""}
                  style={{ "--n": n } as CSSProperties}
                >
                  <Art name="star" size={64} />
                </i>
              ))}
            </div>
          )}
          <strong className="result-score num" aria-label={`점수 ${formatNumber(score)}`}>
            <RollingNumber value={score} ms={700} />
          </strong>
          <p className="num">
            {nextGoal
              ? `${stage.stars ? `별 ${stage.stars + 1}개` : "통과"}까지 ${formatNumber(nextGoal - score)}`
              : stage
                ? "별을 모두 딴 점수예요"
                : record
                  ? previousBest > 0
                    ? `지난 최고 ${formatNumber(previousBest)}`
                    : "첫 기록을 남겼어요"
                  : gap > 0
                    ? `최고 기록까지 ${formatNumber(gap)}`
                    : "최고 기록과 같아요"}
            {result.missionDone && <b>미션 +{formatNumber(stats.missionBonus)}</b>}
          </p>
          <div className="result-face">
            {friends.map((animal, i) => (
              <img
                key={animal}
                className="friend"
                style={{ "--side": i % 2 ? 1 : -1, "--i": i } as CSSProperties}
                data-far={i > 1}
                src={doll("joy", animal)}
                alt=""
                draggable={false}
              />
            ))}
            <img src={doll(face, mainCharacter)} alt="" draggable={false} />
          </div>
        </section>

        <section className="dock">
          <div className="dock-lines cushion">
            {guest && (
              <button type="button" className="guest" onClick={onCollection}>
                <img {...tileImg[guest]} sizes="40px" alt="" draggable={false} />
                <span>
                  {opened.length > 0
                    ? `${josa(opened.map(characterName).join(", "), "을", "를")} 만났어요`
                    : `모으기 선물 ${gathered.length}개가 도착했어요`}
                </span>
                <b>도감 보기</b>
              </button>
            )}
            {rival && (
              <div className="facts two">
                <Fact label="내 점수" value={formatNumber(score)} />
                <Fact label={rival.nickname} value={formatNumber(rival.score)} />
              </div>
            )}
            <div className="facts">
              <Fact label="최대 콤보" value={String(maxCombo)} />
              <Fact label="피버" value={`${feverCount}번`} />
              <Fact label="뽑은 인형" value={formatNumber(caught)} />
            </div>
            <ul className="haul" aria-label="동물마다 뽑은 수">
              {ANIMALS.map((animal, i) => (
                <li key={animal} style={{ "--i": i } as CSSProperties}>
                  <img
                    {...tileImg[animal]}
                    sizes="40px"
                    alt={characterName(animal)}
                    draggable={false}
                  />
                  <b className="num">{stats.haul[animal]}</b>
                  {dollRate(animal, mainCharacter) > 1 && (
                    <em>{dollRate(animal, mainCharacter)}배</em>
                  )}
                </li>
              ))}
            </ul>
            {outcome && (
              <div className="growth">
                <div className="growth-line num">
                  <span>레벨 {levelShown}</span>
                  <span>경험치 +{formatNumber(outcome.xp)}</span>
                  <b role="img" aria-label={`받은 별 ${formatNumber(outcome.stars)}개`}>
                    <Art name="star" size={28} />+{formatNumber(outcome.stars)}
                  </b>
                </div>
                <div
                  className="bar level"
                  role="progressbar"
                  aria-valuenow={levelPercent(profile.xp)}
                  aria-label={`다음 레벨까지 ${XP_PER_LEVEL - (profile.xp % XP_PER_LEVEL)} 경험치`}
                >
                  <i style={{ transform: `scaleX(${levelFill / 100})` }} />
                </div>
                {notes.slice(0, 2).map((note) => (
                  <p key={note}>{note}</p>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-primary start"
            onClick={onReplay}
            disabled={!canReplay}
          >
            {saving ? (
              "기록 저장 중"
            ) : hearts > 0 || !costsHeart ? (
              again
            ) : (
              <>
                하트 채우는 중 <HeartWait profile={profile} />
              </>
            )}
          </button>
          <p className="hearts">
            {costsHeart && (
              <span className="heart-row" aria-hidden="true">
                {Array.from({ length: MAX_HEARTS }, (_, i) => (
                  <i key={i} className={i < hearts ? "on" : ""}>
                    <Art name="heart" size={20} />
                  </i>
                ))}
              </span>
            )}
            <span aria-live="polite">{message}</span>
          </p>
          <nav className="menu three" aria-label="다음 할 일">
            <button type="button" onClick={onLobby}>
              <Art name={stage ? "world" : "home"} size={44} />
              <span>{stage ? "월드로" : "로비로"}</span>
            </button>
            <button type="button" onClick={onRanking}>
              <Art name="trophy" size={44} />
              <span>랭킹</span>
            </button>
            <button type="button" onClick={onShare}>
              <Art name="share" size={44} />
              <span>공유</span>
            </button>
          </nav>
        </section>
      </div>
      {rose && <PrizePop prize={{ art: "crown", text: `레벨 ${profile.level}` }} onDone={calm} />}
    </main>
  );
}

function HeartWait({ profile }: { profile: PlayerProfile }) {
  return useHeartWait(profile);
}
