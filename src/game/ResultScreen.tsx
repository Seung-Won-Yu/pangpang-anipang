import { useEffect, useRef, useState } from "react";
import { MAX_HEARTS } from "@/lib/player";
import type { VersusFinishResult, VersusQueueResult } from "@/lib/versus";
import { bodyImg } from "./art";
import { Burst } from "./burst";
import { ANIMALS, type Animal } from "./engine";
import { Icon } from "./icons";
import { RollingNumber } from "./PlayScreen";
import {
  type ProgressProfile,
  type RewardSummary,
  XP_PER_LEVEL,
  formatNumber,
  josa,
  levelProgressPercent,
} from "./rules";
import type { RushResult } from "./rush";
import { Scene } from "./Scene";
import { sfx } from "./sound";

export function ResultScreen({
  result,
  previousBest,
  reward,
  opened,
  progress,
  mainCharacter,
  hearts,
  heartWait,
  canReplay,
  saving,
  versus,
  versusResult,
  rankingMessage,
  onReplay,
  onLobby,
  onRanking,
  onShare,
}: {
  result: RushResult;
  previousBest: number;
  reward: RewardSummary | null;
  opened: string[];
  progress: ProgressProfile;
  mainCharacter: Animal;
  hearts: number;
  heartWait: string | null;
  canReplay: boolean;
  saving: boolean;
  versus: VersusQueueResult | null;
  versusResult: VersusFinishResult | null;
  rankingMessage: string;
  onReplay: () => void;
  onLobby: () => void;
  onRanking: () => void;
  onShare: () => void;
}) {
  const { score, maxCombo, feverCount, stats } = result;
  const record = score > previousBest;
  // 마지막까지 밀던 손가락이 버튼을 누르지 않게 잠깐 기다린다
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setArmed(true), 420);
    if (record && score > 0) sfx.record();
    return () => window.clearTimeout(timer);
  }, [record, score]);

  // 신기록 축포
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!record || score <= 0) return;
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
  }, [record, score]);

  const title = versusResult
    ? versusResult.result === "win"
      ? "대전에서 이겼어요!"
      : "아깝게 졌어요"
    : score <= 0
      ? "한 번 더 해 볼까요?"
      : record
        ? "최고 기록이에요!"
        : "60초 끝!";
  const gap = previousBest - score;
  const signed = (value: number) => `${value < 0 ? "−" : "+"}${Math.abs(value)}`;
  const notes = [
    versusResult &&
      `대전 보상 RP ${signed(versusResult.rpDelta)}, 별 ${signed(versusResult.rewards.stars)}`,
    result.missionDone && `미션 보너스 ${formatNumber(stats.missionBonus)}점을 받았어요`,
    reward?.dailyCompleted && `오늘 도전 완료, ${reward.streak}일째예요`,
    reward?.unlockedPang && "이제 팡이와 보너스 블록이 나와요",
    opened.length > 0 &&
      `${josa(opened.join(", "), "을", "를")} 만났어요. 도감에서 함께할 수 있어요`,
  ].filter(Boolean) as string[];

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current!.focus({ preventScroll: true }), []);

  return (
    <main className={`screen result ${record && score > 0 ? "record" : ""}`} data-armed={armed}>
      <Scene />
      <div className="result-grid result-modal">
        <section className="result-hero">
          <canvas ref={canvas} className="confetti" aria-hidden="true" />
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <div className="result-face">
            <img src={bodyImg[mainCharacter]} alt="" draggable={false} />
          </div>
          <strong className="result-score num" aria-label={`점수 ${formatNumber(score)}`}>
            <RollingNumber value={score} ms={700} />
          </strong>
          <p className="num">
            {record
              ? previousBest > 0
                ? `지난 최고 ${formatNumber(previousBest)}`
                : "첫 기록을 남겼어요"
              : gap > 0
                ? `최고 기록까지 ${formatNumber(gap)}`
                : "최고 기록과 같아요"}
          </p>
        </section>

        <section className="dock">
          {versus && (
            <div className="facts two">
              <Fact label="내 점수" value={formatNumber(versusResult?.playerScore ?? score)} />
              <Fact
                label={versusResult?.opponent.nickname ?? versus.opponent.nickname}
                value={formatNumber(versusResult?.opponentScore ?? versus.opponent.scoreTarget)}
              />
            </div>
          )}
          <div className="facts">
            <Fact label="최대 콤보" value={String(maxCombo)} />
            <Fact label="피버" value={`${feverCount}번`} />
            <Fact label="터뜨린 블록" value={formatNumber(stats.matchedCells)} />
          </div>
          {reward && (
            <div className="growth">
              <div className="growth-line">
                <span className="num">
                  레벨 {progress.level}
                  {reward.leveledUp && <em>올랐어요</em>}
                </span>
                <span className="num">
                  경험치 +{formatNumber(reward.xp)} · 별 +{formatNumber(reward.stars)}
                </span>
              </div>
              <div
                className="bar level"
                role="progressbar"
                aria-valuenow={levelProgressPercent(progress)}
                aria-label={`다음 레벨까지 ${XP_PER_LEVEL - (progress.xp % XP_PER_LEVEL)} 경험치`}
              >
                <i style={{ transform: `scaleX(${levelProgressPercent(progress) / 100})` }} />
              </div>
              {notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn-primary start"
            onClick={onReplay}
            disabled={!canReplay}
          >
            {saving
              ? "기록 저장 중"
              : hearts > 0
                ? "한 판 더"
                : `하트 채우는 중 ${heartWait ?? ""}`}
          </button>
          <p className="hearts">
            <span className="heart-row" aria-hidden="true">
              {Array.from({ length: MAX_HEARTS }, (_, i) => (
                <i key={i} className={i < hearts ? "on" : ""}>
                  <Icon name="heart" size={16} />
                </i>
              ))}
            </span>
            <span aria-live="polite">{rankingMessage}</span>
          </p>
          <nav className="menu three" aria-label="다음 할 일">
            <button type="button" onClick={onLobby}>
              <Icon name="back" />
              <span>로비로</span>
            </button>
            <button type="button" onClick={onRanking}>
              <Icon name="trophy" />
              <span>랭킹</span>
            </button>
            <button type="button" onClick={onShare}>
              <Icon name="share" />
              <span>공유</span>
            </button>
          </nav>
        </section>
      </div>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong className="num">{value}</strong>
    </div>
  );
}
