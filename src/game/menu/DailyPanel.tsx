import { STREAK_GIFT_DAYS } from "@shared/missions";
import type { PlayerProfile } from "@shared/player";
import { Art } from "../ArtIcon";
import { Icon } from "../icons";
import { formatNumber, liveStreak } from "../rules";
import type { RewardStatus } from "../useRewards";
import { Group, Item, Layout, Meter, Pose, Stars } from "./parts";

const MISSION_ART = { dolls: "gift", specialTriggers: "trophy", maxCombo: "crown" } as const;

export function DailyPanel({
  profile,
  status: { checkin, daily, weekly },
  today,
  onClaimDaily,
  onClaimWeekly,
}: {
  profile: PlayerProfile;
  status: RewardStatus;
  today: string;
  onClaimDaily: () => void;
  onClaimWeekly: (missionId: string) => void;
}) {
  const next = checkin.rewards.find((reward) => reward.day === checkin.currentDay);
  const streak = liveStreak(profile, today);

  return (
    <Layout
      stage={
        <Pose
          animal={profile.mainCharacter}
          title={`${checkin.currentDay}일째`}
          note={checkin.claimedToday ? "내일 또 만나요" : "오늘도 와 줬네요"}
        />
      }
    >
      <ol className="days">
        {checkin.rewards.map((reward) => {
          const done = checkin.claimed.includes(reward.day);
          const now = !done && checkin.currentDay === reward.day;
          return (
            <li
              key={reward.day}
              className={done ? "done" : now ? "now" : ""}
              aria-current={now ? "step" : undefined}
            >
              <span className="num">{reward.day}일</span>
              {done ? <Icon name="check" size={32} /> : <Art name="star" size={32} />}
              <strong className="num">{reward.stars}</strong>
              {done && <span className="sr-only">받음</span>}
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        className="btn-primary"
        onClick={onClaimDaily}
        disabled={checkin.claimedToday}
      >
        {checkin.claimedToday ? "오늘은 받았어요" : `별 ${next?.stars ?? 0}개 받기`}
      </button>

      <Group title="오늘의 도전" note={streak > 0 ? `${streak}일째 이어 왔어요` : ""}>
        <div className="row">
          <Item kind="trophy" />
          <div className="row-text">
            <strong>{daily.title}</strong>
            <small>{STREAK_GIFT_DAYS}일 이을 때마다 해머도 받아요</small>
          </div>
          {daily.done ? (
            <span className="row-done">
              <Icon name="check" size={20} />
              받음
            </span>
          ) : (
            <Stars value={daily.rewardStars} />
          )}
        </div>
      </Group>

      <Group title="이번 주 미션">
        <ul className="rows">
          {weekly.missions.map(({ mission, progress, completed, claimed, rewards }) => (
            <li key={mission.id} className="row">
              <Item kind={MISSION_ART[mission.metric]} />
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
                  aria-label={`${mission.title} 보상, 별 ${rewards.stars}개 받기`}
                  onClick={() => onClaimWeekly(mission.id)}
                >
                  <Stars value={rewards.stars} />
                </button>
              ) : (
                <Stars value={rewards.stars} />
              )}
            </li>
          ))}
        </ul>
      </Group>
    </Layout>
  );
}
