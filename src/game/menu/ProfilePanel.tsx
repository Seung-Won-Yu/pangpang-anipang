import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import type { PlayerProfile, PlayerStats } from "@/lib/player";
import { Item, Pose, Layout, Group, Fact, Meter } from "./parts";
import { submit } from "./submit";
import { XP_PER_LEVEL, accountProviderLabels, formatNumber, vipStatusLabel } from "../rules";

const TIER: Record<PlayerStats["tier"], string> = {
  BRONZE: "브론즈",
  SILVER: "실버",
  GOLD: "골드",
  PLATINUM: "플래티넘",
  DIAMOND: "다이아몬드",
};

export function ProfilePanel({
  player,
  stats,
  loading,
  nickname,
  onNicknameChange,
  onSaveNickname,
}: {
  player: PlayerProfile | null;
  stats: PlayerStats | null;
  loading: boolean;
  nickname: string;
  onNicknameChange: (value: string) => void;
  onSaveNickname: () => void;
}) {
  if (!stats) {
    return (
      <Layout stage={<Pose animal="puppy" title="잠깐만요" />}>
        <p className="quiet">
          {loading || player ? "기록을 불러오고 있어요." : "플레이어 정보를 준비하고 있어요."}
        </p>
      </Layout>
    );
  }

  const xpInLevel = stats.xp % XP_PER_LEVEL;
  const badges = [
    { name: "첫 플레이", kind: "star", value: stats.totalPlays, goal: 1 },
    { name: "콤보 장인", kind: "trophy", value: stats.maxCombo, goal: 8 },
    { name: "특수 인형 20번", kind: "crown", value: stats.totalSpecials, goal: 20 },
  ] as const;
  const vip = (player?.vipUntil ?? 0) > Date.now();

  return (
    <Layout
      stage={
        <Pose
          calm
          animal={stats.mainCharacter}
          title={stats.nickname}
          note={`${isFirebaseConfigured ? `${accountProviderLabels[stats.authProvider] ?? "게스트"} · ` : ""}${TIER[stats.tier]} · RP\u00a0${formatNumber(stats.rp)}`}
        />
      }
    >
      <Group
        title={`레벨 ${stats.level}`}
        note={`${formatNumber(xpInLevel)} / ${formatNumber(XP_PER_LEVEL)}`}
      >
        <Meter value={xpInLevel / XP_PER_LEVEL} label="다음 레벨까지" />
      </Group>

      <form className="field-row" onSubmit={submit(onSaveNickname)}>
        <input
          className="nickname-input"
          value={nickname}
          maxLength={12}
          onChange={(event) => onNicknameChange(event.target.value)}
          aria-label="플레이어 이름"
          placeholder="이름을 입력하세요"
          autoComplete="nickname"
          enterKeyHint="done"
        />
        <button type="submit" disabled={!nickname.trim() || nickname.trim() === stats.nickname}>
          이름 바꾸기
        </button>
      </form>

      <Group title="기록" note={`${formatNumber(stats.totalPlays)}판`}>
        <div className="facts">
          <Fact label="최고 점수" value={formatNumber(stats.bestScore)} />
          <Fact label="평균 점수" value={formatNumber(stats.averageScore)} />
          <Fact label="최대 콤보" value={formatNumber(stats.maxCombo)} />
          <Fact label="맞춘 횟수" value={formatNumber(stats.totalMatches)} />
          <Fact label="쓴 특수 인형" value={formatNumber(stats.totalSpecials)} />
          <Fact label="코인" value={formatNumber(stats.coins)} />
        </div>
      </Group>

      <Group title="업적" note={vip ? vipStatusLabel(player?.vipUntil) : undefined}>
        <ul className="badges">
          {badges.map(({ name, kind, value, goal }) => (
            <li key={name} className={value >= goal ? "" : "locked"}>
              <Item kind={kind} />
              <strong>{name}</strong>
              <span className="num">{value >= goal ? "해냈어요" : `${value} / ${goal}`}</span>
            </li>
          ))}
        </ul>
      </Group>
    </Layout>
  );
}
