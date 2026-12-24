import {
  STREAK_GIFT_DAYS,
  type DailyCheckinStatus,
  type DailyMission,
  type WeeklyMissionStatus,
} from "@/lib/liveOps/missions";
import type { Animal } from "../engine";
import { Art } from "../ArtIcon";
import { Icon } from "../icons";
import { Item, Stars, Pose, Layout, Group, Meter } from "./parts";
import { formatNumber } from "../rules";

export interface Quest extends DailyMission {
  done: boolean;
  /** 이어서 해낸 날 수 */
  streak: number;
}

export function DailyPanel({
  status,
  quest,
  weeklyStatus,
  mainCharacter,
  ready,
  onClaimDaily,
  onClaimWeeklyMission,
}: {
  status: DailyCheckinStatus | null;
  quest: Quest;
  weeklyStatus: WeeklyMissionStatus | null;
  mainCharacter: Animal;
  ready: boolean;
  onClaimDaily: () => void;
  onClaimWeeklyMission: (missionId: string) => void;
}) {
  const claimed = new Set(status?.claimed ?? []);
  const today = status?.rewards.find((reward) => reward.day === status.currentDay);

  return (
    <Layout
      stage={
        <Pose
          animal={mainCharacter}
          title={status ? `${status.currentDay}일째` : "출석"}
          note={status?.claimedToday ? "내일 또 만나요" : "오늘도 와 줬네요"}
        />
      }
    >
      <ol className="days">
        {(status?.rewards ?? []).map((reward) => {
          const done = claimed.has(reward.day);
          const now = !done && status?.currentDay === reward.day;
          return (
            <li key={reward.day} className={done ? "done" : now ? "now" : ""}>
              <span className="num">{reward.day}일</span>
              {done ? <Icon name="check" size={32} /> : <Art name="star" size={32} />}
              <strong className="num">{reward.stars}</strong>
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        className="btn-primary"
        onClick={onClaimDaily}
        disabled={!ready || !status || status.claimedToday}
      >
        {status?.claimedToday
          ? "오늘은 받았어요"
          : today
            ? `별 ${today.stars}개 받기`
            : "준비하고 있어요"}
      </button>

      <Group title="오늘의 도전" note={quest.streak > 0 ? `${quest.streak}일째 이어 왔어요` : ""}>
        <div className="row">
          <Item kind="trophy" />
          <div className="row-text">
            <strong>{quest.title}</strong>
            <small>{STREAK_GIFT_DAYS}일 이을 때마다 해머도 받아요</small>
          </div>
          {quest.done ? (
            <span className="row-done">
              <Icon name="check" size={20} />
              받음
            </span>
          ) : (
            <Stars value={quest.rewardStars} />
          )}
        </div>
      </Group>

      <Group title="이번 주 미션">
        <ul className="rows">
          {(weeklyStatus?.missions ?? []).map(
            ({ mission, progress, completed, claimed, rewards }) => (
              <li key={mission.id} className="row">
                <Item
                  kind={
                    mission.metric === "score"
                      ? "trophy"
                      : mission.metric === "maxCombo"
                        ? "crown"
                        : "gift"
                  }
                />
                <div className="row-text">
                  <strong>{mission.title}</strong>
                  <Meter value={progress / mission.goal} label={mission.title} />
                  <small className="num">
                    {formatNumber(Math.min(progress, mission.goal))} / {formatNumber(mission.goal)}
                  </small>
                </div>
                {claimed ? (
                  <span className="row-done">
                    <Icon name="check" size={20} />
                    받음
                  </span>
                ) : completed ? (
                  <button
                    type="button"
                    className="btn-small"
                    onClick={() => onClaimWeeklyMission(mission.id)}
                    disabled={!ready}
                  >
                    <Stars value={rewards.stars} />
                  </button>
                ) : (
                  <Stars value={rewards.stars} />
                )}
              </li>
            ),
          )}
        </ul>
      </Group>
    </Layout>
  );
}
