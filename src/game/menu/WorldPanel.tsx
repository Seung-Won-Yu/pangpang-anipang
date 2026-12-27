import { useState } from "react";
import type { PlayerProfile } from "@shared/player";
import {
  STAGE_COUNT,
  STAGE_STAR_REWARD,
  stageGoals,
  stageOf,
  type StageProgress,
} from "@shared/stages";
import { Art } from "../ArtIcon";
import { useHeartWait } from "../clock";
import { Icon } from "../icons";
import { formatNumber } from "../rules";
import { WorldMap } from "../WorldMap";
import { Group, Layout } from "./parts";

export function WorldPanel({
  profile,
  progress,
  hearts,
  canStart,
  onPlay,
  onOpenShop,
  onNotify,
}: {
  profile: PlayerProfile;
  progress: StageProgress;
  hearts: number;
  canStart: boolean;
  onPlay: (stage: number) => void;
  onOpenShop: () => void;
  onNotify: (text: string) => void;
}) {
  const heartWait = useHeartWait(profile);
  const [picked, setPicked] = useState<number | null>(null);
  const reached = Math.min(progress.currentStage, STAGE_COUNT);
  const stage = picked ?? reached;
  const stars = progress.stars[stage] ?? 0;
  const total = Object.values(progress.stars).reduce((sum, value) => sum + value, 0);

  return (
    <Layout
      stage={
        <WorldMap
          progress={progress}
          animal={profile.mainCharacter}
          selected={stage}
          onSelect={setPicked}
          onLocked={() => onNotify("앞 스테이지를 먼저 통과하세요.")}
        />
      }
    >
      <Group title={`스테이지 ${stage}`} note={`모은 별 ${total} / ${STAGE_COUNT * 3}`}>
        <p className="stage-note">{stageOf(stage).note}</p>
        <ol className="stage-goals" aria-label="별을 받는 점수">
          {stageGoals(stage).map((goal, i) => (
            <li key={goal} className={i < stars ? "on" : ""}>
              <span role="img" aria-label={`별 ${i + 1}개${i < stars ? ", 땄어요" : ""}`}>
                {Array.from({ length: i + 1 }, (_, n) => (
                  <Art key={n} name="star" size={24} />
                ))}
              </span>
              <strong className="num">{formatNumber(goal)}</strong>
            </li>
          ))}
        </ol>
        <p className="quiet num">
          {hearts <= 0
            ? `하트를 다 썼어요. ${heartWait ?? ""} 뒤에 하나가 차요.`
            : stars < 3
              ? `별을 새로 딸 때마다 보상으로 별 ${STAGE_STAR_REWARD}개를 받아요.`
              : "별을 모두 딴 스테이지예요."}
        </p>
      </Group>
      <div className="actions turn">
        <button
          type="button"
          className="btn-turn"
          onClick={() => setPicked(stage - 1)}
          disabled={stage <= 1}
          aria-label="이전 스테이지"
        >
          <Icon name="back" />
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => (hearts > 0 ? onPlay(stage) : onOpenShop())}
          disabled={hearts > 0 && !canStart}
        >
          {hearts <= 0 ? "하트 채우기" : stars > 0 ? "다시 도전" : "도전"}
        </button>
        <button
          type="button"
          className="btn-turn next"
          onClick={() => setPicked(stage + 1)}
          disabled={stage >= reached}
          aria-label="다음 스테이지"
        >
          <Icon name="back" />
        </button>
      </div>
    </Layout>
  );
}
