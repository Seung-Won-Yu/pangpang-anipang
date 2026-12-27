import { useState } from "react";
import { buildPlayerStats, type PlayerProfile, type PlayerStats } from "@shared/player";
import { XP_PER_LEVEL } from "@shared/runs";
import { isOnline } from "@/lib/firebaseConfig";
import { Fact } from "../numbers";
import { accountProviderLabels, formatNumber, vipStatusLabel } from "../rules";
import { Group, Item, Layout, Meter, Pose } from "./parts";
import { submit } from "../submit";

const TIER: Record<PlayerStats["tier"], string> = {
  BRONZE: "브론즈",
  SILVER: "실버",
  GOLD: "골드",
  PLATINUM: "플래티넘",
  DIAMOND: "다이아몬드",
};

export function ProfilePanel({
  profile,
  onRename,
}: {
  profile: PlayerProfile;
  onRename: (nickname: string) => Promise<boolean>;
}) {
  const stats = buildPlayerStats(profile);
  /** 쓰고 있는 새 이름. 단추를 눌러야 바뀐다 */
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? stats.nickname;
  const rename = async () => {
    if (await onRename(name)) setDraft(null);
  };

  const xpInLevel = stats.xp % XP_PER_LEVEL;
  const badges = [
    { name: "첫 플레이", kind: "star", value: stats.totalPlays, goal: 1 },
    { name: "콤보 장인", kind: "trophy", value: stats.maxCombo, goal: 8 },
    { name: "특수 인형 20번", kind: "crown", value: stats.totalSpecials, goal: 20 },
  ] as const;
  const vip = profile.vipUntil > Date.now();

  return (
    <Layout
      stage={
        <Pose
          calm
          animal={stats.mainCharacter}
          title={stats.nickname}
          note={`${isOnline(profile) ? `${accountProviderLabels[stats.authProvider] ?? "게스트"} · ` : ""}${TIER[stats.tier]} · RP\u00a0${formatNumber(stats.rp)}`}
        />
      }
    >
      <Group
        title={`레벨 ${stats.level}`}
        note={`${formatNumber(xpInLevel)} / ${formatNumber(XP_PER_LEVEL)}`}
      >
        <Meter value={xpInLevel / XP_PER_LEVEL} label="다음 레벨까지" />
      </Group>

      <form className="field-row" onSubmit={submit(() => void rename())}>
        <input
          value={name}
          maxLength={12}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="플레이어 이름"
          placeholder="이름을 입력하세요"
          autoComplete="nickname"
          enterKeyHint="done"
        />
        <button type="submit" disabled={!name.trim() || name.trim() === stats.nickname}>
          이름 바꾸기
        </button>
      </form>

      <Group title="기록" note={`${formatNumber(stats.totalPlays)}판`}>
        <div className="facts">
          <Fact label="최고 점수" value={formatNumber(stats.bestScore)} />
          <Fact label="평균 점수" value={formatNumber(stats.averageScore)} />
          <Fact label="최대 콤보" value={formatNumber(stats.maxCombo)} />
          <Fact label="뽑은 인형" value={formatNumber(stats.totalMatches)} />
          <Fact label="쓴 특수 인형" value={formatNumber(stats.totalSpecials)} />
          <Fact label="코인" value={formatNumber(stats.coins)} />
        </div>
      </Group>

      <Group title="업적" note={vip ? vipStatusLabel(profile.vipUntil) : undefined}>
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
