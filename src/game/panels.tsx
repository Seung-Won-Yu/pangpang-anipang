import type { LeaderboardAudience, LeaderboardEntry, LeaderboardScope } from "@/lib/leaderboard";
import type {
  CharacterDexEntry,
  DailyCheckinStatus,
  SeasonPassStatus,
  SeasonPassTrack,
  ShopItem,
  StageProgress,
  WeeklyMissionStatus,
} from "@/lib/liveOps";
import type { GuildState } from "@/lib/guild";
import type { NotificationPreferences, NotificationTopic } from "@/lib/notifications";
import {
  MAX_HEARTS,
  type AccountProviderKey,
  type AuthProviderId,
  type CharacterId,
  type PlayerProfile,
  type PlayerStats,
} from "@/lib/player";
import type { FriendEntry } from "@/lib/social";
import { animalImg, tileImg } from "./art";
import { SpecialMark } from "./Board";
import type { Animal } from "./engine";
import { Icon } from "./icons";
import {
  OWNED_PER_RUN,
  XP_PER_LEVEL,
  accountProviderLabels,
  characterLevelCost,
  formatNumber,
  onboardingSteps,
  shopCategoryLabel,
  shopPriceLabel,
  stageStarsFromScore,
  vipStatusLabel,
  type LobbyRoute,
  type ProgressProfile,
} from "./rules";
import "./panels.css";

const accountLinkOptions: { key: AccountProviderKey; providerId: AuthProviderId; label: string }[] =
  [
    { key: "google", providerId: "google.com", label: "Google" },
    { key: "apple", providerId: "apple.com", label: "Apple" },
    { key: "kakao", providerId: "oidc.kakao", label: "Kakao" },
  ];

const RARITY: Record<CharacterDexEntry["rarity"], string> = {
  COMMON: "일반",
  RARE: "희귀",
  EPIC: "특급",
};

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-cell">
      <span>{label}</span>
      <strong className="num">{value}</strong>
    </div>
  );
}

export function LobbyMetaScreen({
  route,
  progress,
  player,
  nickname,
  shopItems,
  dailyStatus,
  weeklyMissionStatus,
  seasonPassStatus,
  stageProgress,
  profileStats,
  profileStatsLoading,
  friendCode,
  friends,
  friendInput,
  guildState,
  guildNameInput,
  guildJoinInput,
  socialLoading,
  socialMessage,
  versusStarting,
  characterDex,
  best,
  liveOpsMessage,
  canStart,
  onBack,
  onPlay,
  onNicknameChange,
  onSaveNickname,
  onClaimDaily,
  onClaimWeeklyMission,
  onClaimPassReward,
  onClaimStage,
  onOpenShop,
  onPurchaseItem,
  onClaimAdReward,
  onSetMainCharacter,
  onLevelUpCharacter,
  onFriendInputChange,
  onGuildNameChange,
  onGuildJoinInputChange,
  onInviteFriend,
  onRemoveFriend,
  onBlockFriend,
  onReportFriend,
  onStartVersus,
  onCreateGuild,
  onJoinGuild,
  onLeaveGuild,
  onKickGuildMember,
}: {
  route: Exclude<LobbyRoute, "home">;
  progress: ProgressProfile;
  player: PlayerProfile | null;
  nickname: string;
  shopItems: ShopItem[];
  dailyStatus: DailyCheckinStatus | null;
  weeklyMissionStatus: WeeklyMissionStatus | null;
  seasonPassStatus: SeasonPassStatus | null;
  stageProgress: StageProgress | null;
  profileStats: PlayerStats | null;
  profileStatsLoading: boolean;
  friendCode: string;
  friends: FriendEntry[];
  friendInput: string;
  guildState: GuildState | null;
  guildNameInput: string;
  guildJoinInput: string;
  socialLoading: boolean;
  socialMessage: string;
  versusStarting: boolean;
  characterDex: CharacterDexEntry[];
  best: number;
  liveOpsMessage: string;
  canStart: boolean;
  onBack: () => void;
  onPlay: () => void;
  onNicknameChange: (value: string) => void;
  onSaveNickname: () => void;
  onClaimDaily: () => void;
  onClaimWeeklyMission: (missionId: string) => void;
  onClaimPassReward: (level: number, track: SeasonPassTrack) => void;
  onClaimStage: () => void;
  onOpenShop: () => void;
  onPurchaseItem: (item: ShopItem) => void;
  onClaimAdReward: () => void;
  onSetMainCharacter: (animal: CharacterId) => void;
  onLevelUpCharacter: (character: CharacterDexEntry) => void;
  onFriendInputChange: (value: string) => void;
  onGuildNameChange: (value: string) => void;
  onGuildJoinInputChange: (value: string) => void;
  onInviteFriend: () => void;
  onRemoveFriend: (friendId: string) => void;
  onBlockFriend: (friendId: string) => void;
  onReportFriend: (friendId: string) => void;
  onStartVersus: () => void;
  onCreateGuild: () => void;
  onJoinGuild: () => void;
  onLeaveGuild: () => void;
  onKickGuildMember: (memberId: string) => void;
}) {
  const titles = {
    profile: "프로필",
    world: "월드",
    daily: "출석",
    pass: "패스",
    shop: "상점",
    collection: "도감",
    social: "친구",
  } satisfies Record<Exclude<LobbyRoute, "home">, string>;

  return (
    <section className="meta-panel">
      <header className="meta-panel-head">
        <button type="button" className="meta-back" onClick={onBack} aria-label="로비로 돌아가기">
          <Icon name="back" />
        </button>
        <h1>{titles[route]}</h1>
        <span className="meta-stars">
          <Icon name="star" size={18} />
          <b className="num">{formatNumber(player?.stars ?? progress.stars)}</b>
        </span>
      </header>

      {liveOpsMessage && <div className="meta-toast">{liveOpsMessage}</div>}

      {route === "profile" && (
        <ProfilePanel
          player={player}
          stats={profileStats}
          loading={profileStatsLoading}
          characters={characterDex}
          nickname={nickname}
          onNicknameChange={onNicknameChange}
          onSaveNickname={onSaveNickname}
        />
      )}
      {route === "world" && (
        <WorldPanel
          progress={stageProgress}
          best={best}
          canStart={canStart}
          onPlay={onPlay}
          onClaimStage={onClaimStage}
        />
      )}
      {route === "daily" && (
        <DailyPanel
          status={dailyStatus}
          weeklyStatus={weeklyMissionStatus}
          player={player}
          onClaimDaily={onClaimDaily}
          onClaimWeeklyMission={onClaimWeeklyMission}
        />
      )}
      {route === "pass" && (
        <PassPanel
          status={seasonPassStatus}
          player={player}
          onClaimReward={onClaimPassReward}
          onOpenShop={onOpenShop}
        />
      )}
      {route === "shop" && (
        <ShopPanel
          items={shopItems}
          progress={progress}
          player={player}
          onPurchaseItem={onPurchaseItem}
          onClaimAdReward={onClaimAdReward}
        />
      )}
      {route === "social" && (
        <SocialPanel
          code={friendCode}
          friends={friends}
          input={friendInput}
          currentUserId={player?.uid ?? ""}
          guildState={guildState}
          guildNameInput={guildNameInput}
          guildJoinInput={guildJoinInput}
          loading={socialLoading}
          message={socialMessage}
          canStart={canStart}
          versusStarting={versusStarting}
          onInputChange={onFriendInputChange}
          onGuildNameChange={onGuildNameChange}
          onGuildJoinInputChange={onGuildJoinInputChange}
          onInviteFriend={onInviteFriend}
          onRemoveFriend={onRemoveFriend}
          onBlockFriend={onBlockFriend}
          onReportFriend={onReportFriend}
          onStartVersus={onStartVersus}
          onCreateGuild={onCreateGuild}
          onJoinGuild={onJoinGuild}
          onLeaveGuild={onLeaveGuild}
          onKickGuildMember={onKickGuildMember}
        />
      )}
      {route === "collection" && (
        <CollectionPanel
          characters={characterDex}
          player={player}
          onSetMainCharacter={onSetMainCharacter}
          onLevelUpCharacter={onLevelUpCharacter}
        />
      )}
    </section>
  );
}

function ProfilePanel({
  player,
  stats,
  loading,
  characters,
  nickname,
  onNicknameChange,
  onSaveNickname,
}: {
  player: PlayerProfile | null;
  stats: PlayerStats | null;
  loading: boolean;
  characters: CharacterDexEntry[];
  nickname: string;
  onNicknameChange: (value: string) => void;
  onSaveNickname: () => void;
}) {
  const mainCharacter = stats?.mainCharacter ?? player?.mainCharacter ?? "puppy";
  const character = characters.find((item) => item.animal === mainCharacter);
  const xpInLevel = stats ? stats.xp % XP_PER_LEVEL : 0;
  const xpPercent = Math.min(100, Math.round((xpInLevel / XP_PER_LEVEL) * 100));
  const badges = [
    {
      label: "첫걸음",
      title: stats && stats.totalPlays > 0 ? "첫 플레이" : "도전 대기",
      active: Boolean(stats && stats.totalPlays > 0),
    },
    {
      label: "콤보",
      title: stats && stats.maxCombo >= 8 ? "콤보 장인" : "콤보 연습",
      active: Boolean(stats && stats.maxCombo >= 8),
    },
    {
      label: "특수 블록",
      title: stats && stats.totalSpecials >= 20 ? "스페셜 마스터" : "스페셜 수집",
      active: Boolean(stats && stats.totalSpecials >= 20),
    },
  ];

  if (!stats) {
    return (
      <div className="meta-stack">
        <div className="profile-empty-card">
          <strong>{loading ? "통계 불러오는 중" : "계정 준비 중"}</strong>
          <span>
            {player ? "프로필 데이터를 정리하고 있어요." : "플레이어 정보를 먼저 준비해요."}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="meta-stack">
      <div className="profile-hero-card">
        <div className="profile-avatar">
          <img
            src={animalImg[mainCharacter]}
            alt={character?.name ?? mainCharacter}
            draggable={false}
          />
        </div>
        <div className="profile-hero-copy">
          <strong>{stats.nickname}</strong>
          <small>
            {accountProviderLabels[stats.authProvider] ?? "게스트"} · {stats.tier} · RP{" "}
            {formatNumber(stats.rp)} · {character?.name ?? "대표 동물"}
          </small>
        </div>
      </div>

      <form
        className="field-row"
        onSubmit={(event) => {
          event.preventDefault();
          onSaveNickname();
        }}
      >
        <input
          className="nickname-input"
          value={nickname}
          maxLength={12}
          onChange={(event) => onNicknameChange(event.target.value)}
          aria-label="플레이어 이름"
          placeholder="이름을 입력하세요"
          enterKeyHint="done"
        />
        <button type="submit">이름 저장</button>
      </form>

      <div className="profile-level-card">
        <div>
          <span>레벨 {stats.level}</span>
          <strong>
            {formatNumber(xpInLevel)} / {formatNumber(XP_PER_LEVEL)} XP
          </strong>
        </div>
        <div className="pass-meter" aria-hidden="true">
          <i style={{ width: `${xpPercent}%` }} />
        </div>
      </div>

      <div className="profile-stat-grid">
        <ProfileStatTile label="최고 점수" value={formatNumber(stats.bestScore)} />
        <ProfileStatTile label="평균 점수" value={formatNumber(stats.averageScore)} />
        <ProfileStatTile label="플레이" value={`${formatNumber(stats.totalPlays)}회`} />
        <ProfileStatTile label="최대 콤보" value={`x${formatNumber(stats.maxCombo)}`} />
        <ProfileStatTile label="매치 수" value={formatNumber(stats.totalMatches)} />
        <ProfileStatTile label="특수 발동" value={formatNumber(stats.totalSpecials)} />
      </div>

      <div className="profile-wallet-row">
        <span>별 {formatNumber(stats.stars)}</span>
        <span>코인 {formatNumber(stats.coins)}</span>
        <span>
          하트 {stats.hearts}/{MAX_HEARTS}
        </span>
        <span>{vipStatusLabel(stats.vipUntil)}</span>
      </div>

      <div className="profile-badge-row" aria-label="업적">
        {badges.map((badge) => (
          <div className={`profile-badge ${badge.active ? "active" : ""}`} key={badge.label}>
            <span>{badge.label}</span>
            <strong>{badge.title}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProfileStatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="profile-stat-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function WorldPanel({
  progress,
  best,
  canStart,
  onPlay,
  onClaimStage,
}: {
  progress: StageProgress | null;
  best: number;
  canStart: boolean;
  onPlay: () => void;
  onClaimStage: () => void;
}) {
  const currentStage = progress?.currentStage ?? 1;
  const earnedStars = stageStarsFromScore(best);
  const totalStars = Object.values(progress?.stars || {}).reduce(
    (total, value) => total + value,
    0,
  );
  const stages = Array.from({ length: 12 }, (_, index) => index + 1);

  return (
    <div className="meta-stack">
      <div className="world-summary">
        <StatCell label="스테이지" value={String(Math.min(currentStage, 12))} />
        <StatCell label="최고 점수" value={formatNumber(best)} />
        <StatCell label="모은 별" value={String(totalStars)} />
      </div>

      <div className="stage-grid" aria-label="월드 스테이지">
        {stages.map((stage) => {
          const stars = progress?.stars[String(stage)] || 0;
          const locked = stage > currentStage;
          const active = stage === Math.min(currentStage, 12);
          return (
            <div
              key={stage}
              className={`stage-node ${locked ? "locked" : ""} ${active ? "active" : ""}`}
            >
              <strong>{stage}</strong>
              <span>{"★".repeat(stars).padEnd(3, "☆")}</span>
            </div>
          );
        })}
      </div>

      <div className="meta-action-row">
        <button
          type="button"
          className="meta-action-button primary"
          onClick={onPlay}
          disabled={!canStart}
        >
          도전
        </button>
        <button
          type="button"
          className="meta-action-button"
          onClick={onClaimStage}
          disabled={earnedStars <= 0}
        >
          별 저장
        </button>
      </div>
    </div>
  );
}

function DailyPanel({
  status,
  weeklyStatus,
  player,
  onClaimDaily,
  onClaimWeeklyMission,
}: {
  status: DailyCheckinStatus | null;
  weeklyStatus: WeeklyMissionStatus | null;
  player: PlayerProfile | null;
  onClaimDaily: () => void;
  onClaimWeeklyMission: (missionId: string) => void;
}) {
  const claimed = new Set(status?.claimed || []);

  return (
    <div className="meta-stack">
      <div className="daily-strip">
        <strong>{status?.currentDay ?? "-"}일째</strong>
        <em>{status?.claimedToday ? "오늘 보상을 받았어요" : "오늘 보상을 받을 수 있어요"}</em>
      </div>

      <div className="daily-reward-grid">
        {(status?.rewards || []).map((reward) => (
          <div
            key={reward.day}
            className={`daily-reward ${claimed.has(reward.day) ? "claimed" : ""} ${
              status?.currentDay === reward.day ? "current" : ""
            }`}
          >
            <span>{reward.day}</span>
            <strong>{reward.label}</strong>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="meta-action-button primary"
        onClick={onClaimDaily}
        disabled={!player || status?.claimedToday}
      >
        {status?.claimedToday ? "수령 완료" : "받기"}
      </button>

      <div className="weekly-mission-card">
        <div className="weekly-mission-head">
          <strong>주간 미션</strong>
          <em>{weeklyStatus ? `${weeklyStatus.missions.length}개` : "준비 중"}</em>
        </div>
        <div className="weekly-mission-list">
          {(weeklyStatus?.missions || []).map((item) => {
            const percent = Math.min(100, Math.round((item.progress / item.mission.goal) * 100));
            return (
              <div className="weekly-mission-row" key={item.mission.id}>
                <div>
                  <span>{item.mission.title}</span>
                  <strong>
                    {formatNumber(item.progress)} / {formatNumber(item.mission.goal)}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => onClaimWeeklyMission(item.mission.id)}
                  disabled={!player || item.claimed || !item.completed}
                >
                  {item.claimed ? "완료" : `+${item.rewards.stars}`}
                </button>
                <i aria-hidden="true">
                  <b style={{ width: `${percent}%` }} />
                </i>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PassPanel({
  status,
  player,
  onClaimReward,
  onOpenShop,
}: {
  status: SeasonPassStatus | null;
  player: PlayerProfile | null;
  onClaimReward: (level: number, track: SeasonPassTrack) => void;
  onOpenShop: () => void;
}) {
  if (!status) {
    return (
      <div className="meta-stack">
        <div className="pass-hero">
          <div className="pass-hero-head">
            <strong>컬러 러시 패스</strong>
            <em>로딩 중</em>
          </div>
          <div className="pass-progress-row">
            <span>레벨 -</span>
            <strong>계정 준비 중</strong>
          </div>
          <div className="pass-meter" aria-hidden="true">
            <i style={{ width: "0%" }} />
          </div>
        </div>
      </div>
    );
  }

  const xpPercent = Math.min(100, Math.round((status.xp / status.xpToNext) * 100));

  return (
    <div className="meta-stack">
      <div className="pass-hero">
        <div className="pass-hero-head">
          <strong>{status.season.title}</strong>
          <em>{status.premium ? "프리미엄 보유" : "프리미엄 잠김"}</em>
        </div>
        <div className="pass-progress-row">
          <span>레벨 {status?.currentLevel ?? "-"}</span>
          <strong>{`${status.xp} / ${status.xpToNext} XP`}</strong>
        </div>
        <div className="pass-meter" aria-hidden="true">
          <i style={{ width: `${xpPercent}%` }} />
        </div>
      </div>

      {!status.premium && (
        <button
          type="button"
          className="meta-action-button pass-premium-button"
          onClick={onOpenShop}
        >
          프리미엄 패스 보기
        </button>
      )}

      <div className="pass-track-list">
        {status.tiers.map((tier) => (
          <div
            className={`pass-tier-row ${tier.unlocked ? "unlocked" : "locked"}`}
            key={tier.level}
          >
            <div className="pass-level-chip">{tier.level}</div>
            <PassRewardButton
              tier={tier}
              track="free"
              player={player}
              status={status}
              onClaimReward={onClaimReward}
            />
            <PassRewardButton
              tier={tier}
              track="premium"
              player={player}
              status={status}
              onClaimReward={onClaimReward}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function PassRewardButton({
  tier,
  track,
  player,
  status,
  onClaimReward,
}: {
  tier: SeasonPassStatus["tiers"][number];
  track: SeasonPassTrack;
  player: PlayerProfile | null;
  status: SeasonPassStatus;
  onClaimReward: (level: number, track: SeasonPassTrack) => void;
}) {
  const claimed = tier.claimed[track];
  const levelLocked = !tier.unlocked;
  const premiumLocked = track === "premium" && !status.premium;
  const canClaim = Boolean(player && !claimed && !levelLocked && !premiumLocked);
  const buttonText = claimed ? "완료" : levelLocked ? "잠김" : premiumLocked ? "프리미엄" : "받기";
  const reward = tier[track];

  return (
    <button
      type="button"
      className={`pass-reward ${track} ${claimed ? "claimed" : ""}`}
      onClick={() => onClaimReward(tier.level, track)}
      disabled={!canClaim}
    >
      <span>{track === "free" ? "무료" : "프리미엄"}</span>
      <strong>{reward.label}</strong>
      <small>{buttonText}</small>
    </button>
  );
}

const OWNED_ITEMS = [
  ["hint", "힌트"],
  ["shuffle", "섞기"],
  ["timePlus", "3초 더"],
  ["hammer", "해머"],
] as const;

function ShopPanel({
  items,
  progress,
  player,
  onPurchaseItem,
  onClaimAdReward,
}: {
  items: ShopItem[];
  progress: ProgressProfile;
  player: PlayerProfile | null;
  onPurchaseItem: (item: ShopItem) => void;
  onClaimAdReward: () => void;
}) {
  const stars = player?.stars ?? progress.stars;
  const orderedItems = [...items].sort((a, b) => a.category.localeCompare(b.category));

  return (
    <div className="meta-stack">
      <div className="shop-wallet">
        <strong>별 {formatNumber(stars)}</strong>
        <em>{vipStatusLabel(player?.vipUntil)}</em>
      </div>

      {player && (
        <div className="shop-owned">
          <strong>가진 도움 아이템</strong>
          <ul>
            {OWNED_ITEMS.map(([key, label]) => (
              <li key={key}>
                {label} <b className="num">{player.inventory[key]}</b>
              </li>
            ))}
          </ul>
          <small>판마다 기본으로 받는 것에 더해 종류마다 {OWNED_PER_RUN}개까지 써요.</small>
        </div>
      )}

      <div className="ad-reward-row">
        <div>
          <strong>광고 보고 하트 받기</strong>
          <small>보상형 광고 완료 후 서버에서 지급돼요.</small>
        </div>
        <button type="button" onClick={onClaimAdReward} disabled={!player}>
          +하트
        </button>
      </div>

      <div className="shop-list">
        {orderedItems.map((item) => (
          <div className="shop-row" key={item.id}>
            <div>
              <span>{shopCategoryLabel(item.category)}</span>
              <strong>{item.name}</strong>
              <small>{item.desc}</small>
            </div>
            <em>{item.tag ?? shopPriceLabel(item)}</em>
            <button type="button" onClick={() => onPurchaseItem(item)} disabled={!player}>
              {item.currency === "iap" ? "확인" : "구매"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function SocialPanel({
  code,
  friends,
  input,
  currentUserId,
  guildState,
  guildNameInput,
  guildJoinInput,
  loading,
  message,
  canStart,
  versusStarting,
  onInputChange,
  onGuildNameChange,
  onGuildJoinInputChange,
  onInviteFriend,
  onRemoveFriend,
  onBlockFriend,
  onReportFriend,
  onStartVersus,
  onCreateGuild,
  onJoinGuild,
  onLeaveGuild,
  onKickGuildMember,
}: {
  code: string;
  friends: FriendEntry[];
  input: string;
  currentUserId: string;
  guildState: GuildState | null;
  guildNameInput: string;
  guildJoinInput: string;
  loading: boolean;
  message: string;
  canStart: boolean;
  versusStarting: boolean;
  onInputChange: (value: string) => void;
  onGuildNameChange: (value: string) => void;
  onGuildJoinInputChange: (value: string) => void;
  onInviteFriend: () => void;
  onRemoveFriend: (friendId: string) => void;
  onBlockFriend: (friendId: string) => void;
  onReportFriend: (friendId: string) => void;
  onStartVersus: () => void;
  onCreateGuild: () => void;
  onJoinGuild: () => void;
  onLeaveGuild: () => void;
  onKickGuildMember: (memberId: string) => void;
}) {
  return (
    <div className="meta-stack">
      <div className="social-code-card">
        <div>
          <span>내 친구 코드</span>
          <strong>{code || "------"}</strong>
        </div>
        <em>{loading ? "확인 중" : `${friends.length}명`}</em>
      </div>

      <div className="versus-entry-card">
        <div>
          <strong>라이벌 대전</strong>
          <small>내 점수와 상대 목표 점수로 RP를 겨뤄요.</small>
        </div>
        <button type="button" onClick={onStartVersus} disabled={!canStart || versusStarting}>
          {versusStarting ? "매칭 중" : "대전 찾기"}
        </button>
      </div>

      <div className="social-invite-row">
        <input
          value={input}
          maxLength={6}
          onChange={(event) => onInputChange(event.target.value)}
          placeholder="친구 코드"
          aria-label="친구 코드"
        />
        <button type="button" onClick={onInviteFriend} disabled={loading || input.length !== 6}>
          추가
        </button>
      </div>

      {message && <div className="meta-toast">{message}</div>}

      <GuildPanel
        state={guildState}
        currentUserId={currentUserId}
        nameInput={guildNameInput}
        joinInput={guildJoinInput}
        loading={loading}
        onNameChange={onGuildNameChange}
        onJoinInputChange={onGuildJoinInputChange}
        onCreateGuild={onCreateGuild}
        onJoinGuild={onJoinGuild}
        onLeaveGuild={onLeaveGuild}
        onKickMember={onKickGuildMember}
      />

      <div className="friend-list">
        {friends.length ? (
          friends.map((friend) => (
            <article className="friend-card" key={friend.id}>
              <div className="friend-avatar">
                <img src={animalImg[friend.animal]} alt={friend.nickname} draggable={false} />
                <i className={friend.isOnline ? "online" : ""} />
              </div>
              <div>
                <strong>{friend.nickname}</strong>
                <span>
                  최고 {formatNumber(friend.bestScore)}
                  {friend.lastSeen ? ` · ${new Date(friend.lastSeen).toLocaleDateString()}` : ""}
                </span>
              </div>
              <div className="friend-actions">
                <button type="button" onClick={() => onReportFriend(friend.id)} disabled={loading}>
                  신고
                </button>
                <button type="button" onClick={() => onBlockFriend(friend.id)} disabled={loading}>
                  차단
                </button>
                <button type="button" onClick={() => onRemoveFriend(friend.id)} disabled={loading}>
                  삭제
                </button>
              </div>
            </article>
          ))
        ) : (
          <div className="friend-empty">
            <strong>{loading ? "친구 불러오는 중" : "친구 코드로 추가"}</strong>
            <span>서로의 6자리 코드를 입력하면 친구 랭킹 기반이 준비돼요.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function GuildPanel({
  state,
  currentUserId,
  nameInput,
  joinInput,
  loading,
  onNameChange,
  onJoinInputChange,
  onCreateGuild,
  onJoinGuild,
  onLeaveGuild,
  onKickMember,
}: {
  state: GuildState | null;
  currentUserId: string;
  nameInput: string;
  joinInput: string;
  loading: boolean;
  onNameChange: (value: string) => void;
  onJoinInputChange: (value: string) => void;
  onCreateGuild: () => void;
  onJoinGuild: () => void;
  onLeaveGuild: () => void;
  onKickMember: (memberId: string) => void;
}) {
  const guild = state?.guild ?? null;
  const boss = state?.boss ?? guild?.boss ?? null;
  const canManageMembers = Boolean(guild && currentUserId && guild.ownerId === currentUserId);
  const bossProgress = boss
    ? Math.min(100, Math.round(((boss.hpMax - boss.hp) / boss.hpMax) * 100))
    : 0;

  if (!guild) {
    return (
      <div className="guild-empty-card">
        <div>
          <strong>길드 만들기</strong>
          <small>친구들과 주간 보스 점수를 함께 쌓아요.</small>
        </div>
        <div className="guild-form-row">
          <input
            value={nameInput}
            maxLength={16}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="길드 이름"
            aria-label="길드 이름"
          />
          <button type="button" onClick={onCreateGuild} disabled={loading || nameInput.length < 2}>
            생성
          </button>
        </div>
        <div className="guild-form-row">
          <input
            value={joinInput}
            maxLength={32}
            onChange={(event) => onJoinInputChange(event.target.value)}
            placeholder="길드 ID"
            aria-label="길드 ID"
          />
          <button type="button" onClick={onJoinGuild} disabled={loading || !joinInput}>
            가입
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="guild-card">
      <div className="guild-hero">
        <div>
          <strong>{guild.name}</strong>
          <small>
            레벨 {guild.level} · 멤버 {guild.memberCount}명 · ID {guild.id}
          </small>
        </div>
        <button type="button" onClick={onLeaveGuild} disabled={loading}>
          나가기
        </button>
      </div>
      <div className="guild-boss-card">
        <div className="guild-boss-icon">보스</div>
        <div>
          <strong>레인보우 드래곤</strong>
          <small>
            {formatNumber(guild.weeklyScore)} 기여 · HP {formatNumber(boss?.hp ?? 0)}
          </small>
        </div>
        <em>{bossProgress}%</em>
        <div className="guild-boss-meter">
          <i style={{ width: `${bossProgress}%` }} />
        </div>
      </div>
      <div className="guild-member-list">
        {(state?.members ?? []).slice(0, 4).map((member) => (
          <div className="guild-member-row" key={member.id}>
            <img src={animalImg[member.animal]} alt={member.nickname} draggable={false} />
            <div>
              <strong>{member.nickname}</strong>
              <span>
                {member.role === "leader" ? "길드장" : "멤버"} · 기여도{" "}
                {formatNumber(member.weeklyContribution)}
              </span>
            </div>
            {canManageMembers && member.id !== currentUserId && (
              <button type="button" onClick={() => onKickMember(member.id)} disabled={loading}>
                내보내기
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CollectionPanel({
  characters,
  player,
  onSetMainCharacter,
  onLevelUpCharacter,
}: {
  characters: CharacterDexEntry[];
  player: PlayerProfile | null;
  onSetMainCharacter: (animal: CharacterId) => void;
  onLevelUpCharacter: (character: CharacterDexEntry) => void;
}) {
  return (
    <div className="collection-grid">
      {characters.map((character) => {
        const isMain = player?.mainCharacter === character.animal;
        const cost = characterLevelCost(character);
        return (
          <article
            className={`collection-card ${character.unlocked ? "" : "locked"} ${
              isMain ? "main" : ""
            }`}
            key={character.animal}
          >
            <div className="collection-portrait">
              <img src={animalImg[character.animal]} alt={character.name} draggable={false} />
            </div>
            <div className="collection-copy">
              <strong>{character.name}</strong>
              <small>
                {RARITY[character.rarity]} · {character.role}
              </small>
              <p>{character.skill}</p>
            </div>
            <div className="collection-stats">
              <span>레벨 {character.level}</span>
              <span>친밀도 {character.affinity}</span>
            </div>
            <div className="collection-actions">
              <button
                type="button"
                onClick={() => onSetMainCharacter(character.animal)}
                disabled={!character.unlocked || isMain}
              >
                {isMain ? "대표 동물" : "대표로"}
              </button>
              <button
                type="button"
                onClick={() => onLevelUpCharacter(character)}
                disabled={!character.unlocked || !player}
              >
                강화 {cost}별
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Leaderboard({
  scores,
  loading,
  scope,
}: {
  scores: LeaderboardEntry[];
  loading: boolean;
  scope: LeaderboardScope;
}) {
  const topScores = scores.slice(0, 20);
  return (
    <div className="leaderboard-box">
      {loading ? (
        <div className="leaderboard-empty">불러오는 중...</div>
      ) : topScores.length ? (
        <div>
          {topScores.map((entry, index) => (
            <div className="leaderboard-row" key={`${entry.id ?? entry.nickname}-${index}`}>
              <span className="rank">{index + 1}</span>
              <span className="name">{entry.nickname}</span>
              <span className="combo">x{entry.maxCombo}</span>
              <strong>{formatNumber(entry.score)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="leaderboard-empty">
          {scope === "today" ? "오늘 첫 기록을 남겨보세요." : "첫 기록을 남겨보세요."}
        </div>
      )}
    </div>
  );
}

export function RankingModal({
  leaderboards,
  scope,
  onScopeChange,
  audience,
  onAudienceChange,
  loading,
  online,
  onClose,
}: {
  leaderboards: Record<LeaderboardScope, LeaderboardEntry[]>;
  scope: LeaderboardScope;
  onScopeChange: (scope: LeaderboardScope) => void;
  audience: LeaderboardAudience;
  onAudienceChange: (audience: LeaderboardAudience) => void;
  loading: boolean;
  online: boolean;
  onClose: () => void;
}) {
  const scores = leaderboards[scope];
  return (
    <div className="ranking-modal-backdrop" role="dialog" aria-modal="true" aria-label="랭킹">
      <div className="ranking-modal">
        <div className="ranking-modal-head">
          <div>
            <strong>랭킹</strong>
            <span>{online ? "온라인 기록" : "이 기기의 기록"}</span>
          </div>
          <button className="ranking-close" onClick={onClose} aria-label="랭킹 닫기">
            <Icon name="close" />
          </button>
        </div>
        <div className="ranking-tabs audience-tabs" role="tablist" aria-label="랭킹 대상">
          <button
            className={`ranking-tab ${audience === "global" ? "active" : ""}`}
            role="tab"
            aria-selected={audience === "global"}
            onClick={() => onAudienceChange("global")}
          >
            전체
          </button>
          <button
            className={`ranking-tab ${audience === "friends" ? "active" : ""}`}
            role="tab"
            aria-selected={audience === "friends"}
            onClick={() => onAudienceChange("friends")}
          >
            친구
          </button>
        </div>
        <div className="ranking-tabs" role="tablist" aria-label="랭킹 범위">
          <button
            className={`ranking-tab ${scope === "today" ? "active" : ""}`}
            role="tab"
            aria-selected={scope === "today"}
            onClick={() => onScopeChange("today")}
          >
            오늘
          </button>
          <button
            className={`ranking-tab ${scope === "weekly" ? "active" : ""}`}
            role="tab"
            aria-selected={scope === "weekly"}
            onClick={() => onScopeChange("weekly")}
          >
            주간
          </button>
          <button
            className={`ranking-tab ${scope === "all" ? "active" : ""}`}
            role="tab"
            aria-selected={scope === "all"}
            onClick={() => onScopeChange("all")}
          >
            전체
          </button>
        </div>
        <Leaderboard scores={scores} loading={loading} scope={scope} />
      </div>
    </div>
  );
}

export function AccountModal({
  player,
  message,
  busyProvider,
  restoreBusy,
  restoreCode,
  restoreInput,
  deleteArmed,
  notificationPrefs,
  onLink,
  onCopyId,
  onToggleNotification,
  onCreateRestoreCode,
  onRestoreInputChange,
  onRestoreProfile,
  onExportData,
  onDeleteAccount,
  onClose,
}: {
  player: PlayerProfile | null;
  message: string;
  busyProvider: AccountProviderKey | null;
  restoreBusy: boolean;
  restoreCode: string;
  restoreInput: string;
  deleteArmed: boolean;
  notificationPrefs: NotificationPreferences | null;
  onLink: (provider: AccountProviderKey) => void;
  onCopyId: () => void;
  onToggleNotification: (topic?: NotificationTopic) => void;
  onCreateRestoreCode: () => void;
  onRestoreInputChange: (value: string) => void;
  onRestoreProfile: () => void;
  onExportData: () => void;
  onDeleteAccount: () => void;
  onClose: () => void;
}) {
  const linked = new Set(player?.linkedProviders ?? ["anonymous"]);
  const providerSummary = player
    ? (player.linkedProviders || ["anonymous"])
        .map((provider) => accountProviderLabels[provider])
        .filter(Boolean)
        .join(" · ")
    : "준비 중";
  const prefs = notificationPrefs ?? { pushEnabled: true, topics: [] };
  const notificationTopics: { topic: NotificationTopic; label: string }[] = [
    { topic: "heart_full", label: "하트" },
    { topic: "friend_score", label: "친구" },
    { topic: "daily_reminder", label: "출석" },
    { topic: "season_ending", label: "시즌" },
  ];

  return (
    <div className="ranking-modal-backdrop" role="dialog" aria-modal="true" aria-label="계정">
      <div className="ranking-modal account-modal">
        <div className="ranking-modal-head">
          <div>
            <strong>계정</strong>
            <span>{providerSummary}</span>
          </div>
          <button className="ranking-close" onClick={onClose} aria-label="계정 닫기">
            <Icon name="close" />
          </button>
        </div>

        <div className="account-summary">
          <span>내 ID</span>
          <button type="button" onClick={onCopyId} disabled={!player}>
            {player ? player.uid.slice(-10).toUpperCase() : "준비 중"}
          </button>
        </div>

        <div className="account-link-list">
          {accountLinkOptions.map((option) => {
            const isLinked = linked.has(option.providerId);
            return (
              <button
                type="button"
                key={option.key}
                className={`account-link-button ${isLinked ? "linked" : ""}`}
                disabled={!player || busyProvider !== null || isLinked}
                onClick={() => onLink(option.key)}
              >
                <span>{option.label}</span>
                <strong>
                  {isLinked ? "연결됨" : busyProvider === option.key ? "연결 중..." : "연동"}
                </strong>
              </button>
            );
          })}
        </div>

        <div className="account-notification-panel">
          <div className="account-notification-head">
            <div>
              <strong>{prefs.pushEnabled ? "알림 켜짐" : "알림 꺼짐"}</strong>
            </div>
            <button type="button" onClick={() => onToggleNotification()} disabled={!player}>
              {prefs.pushEnabled ? "끄기" : "켜기"}
            </button>
          </div>
          <div className="account-topic-row">
            {notificationTopics.map((item) => {
              const active = prefs.topics.includes(item.topic);
              return (
                <button
                  type="button"
                  key={item.topic}
                  className={active ? "active" : ""}
                  onClick={() => onToggleNotification(item.topic)}
                  disabled={!player || !prefs.pushEnabled}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="account-restore-panel">
          <div>
            <strong>{restoreCode || "다른 기기 복원"}</strong>
          </div>
          <button type="button" onClick={onCreateRestoreCode} disabled={!player || restoreBusy}>
            {restoreBusy && !restoreInput ? "처리 중" : "코드 만들기"}
          </button>
          <div className="account-restore-input">
            <input
              value={restoreInput}
              maxLength={6}
              onChange={(event) => onRestoreInputChange(event.target.value)}
              placeholder="6자리 코드"
              aria-label="복원 코드"
            />
            <button
              type="button"
              onClick={onRestoreProfile}
              disabled={!player || restoreBusy || restoreInput.length !== 6}
            >
              복원
            </button>
          </div>
        </div>

        <p className="account-note">
          소셜 계정 연동이 가장 안전해요. 복원 코드는 기존 기기에서 만들고 10분 안에 새 기기에서
          입력하세요.
        </p>
        <button
          type="button"
          className="account-export-button"
          onClick={onExportData}
          disabled={!player || busyProvider !== null || restoreBusy}
        >
          계정 데이터 내보내기
        </button>
        <button
          type="button"
          className={`account-danger-button ${deleteArmed ? "armed" : ""}`}
          onClick={onDeleteAccount}
          disabled={!player || busyProvider !== null || restoreBusy}
        >
          {deleteArmed ? "정말 삭제" : "계정 삭제"}
        </button>
        {message && <div className="account-message">{message}</div>}
      </div>
    </div>
  );
}

export function OnboardingModal({
  step,
  onStepChange,
  onNext,
  onClose,
}: {
  step: number;
  onStepChange: (step: number) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const current = onboardingSteps[step];
  const isLast = step === onboardingSteps.length - 1;

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-label="게임 방법">
      <section className="onboarding-card">
        <div className="onboarding-head">
          <div>
            <strong>게임 방법</strong>
            <span>
              {step + 1} / {onboardingSteps.length}
            </span>
          </div>
          <button className="onboarding-skip" onClick={onClose}>
            건너뛰기
          </button>
        </div>

        <OnboardingVisual step={step} />

        <div className="onboarding-copy">
          <h2>{current.title}</h2>
          <p>{current.detail}</p>
          <div className="onboarding-tips">
            {current.tips.map((tip) => (
              <span key={tip}>{tip}</span>
            ))}
          </div>
        </div>

        <div className="onboarding-dots" aria-label="온보딩 단계">
          {onboardingSteps.map((item, index) => (
            <button
              key={item.title}
              className={index === step ? "active" : ""}
              onClick={() => onStepChange(index)}
              aria-label={`${index + 1}단계 보기`}
            />
          ))}
        </div>

        <div className="onboarding-actions">
          <button
            className="btn-secondary"
            onClick={() => onStepChange(Math.max(0, step - 1))}
            disabled={step === 0}
          >
            이전
          </button>
          <button className="btn-primary" onClick={onNext}>
            {isLast ? "로비로 가기" : "다음"}
          </button>
        </div>
      </section>
    </div>
  );
}

function OnboardingVisual({ step }: { step: number }) {
  if (step === 0) {
    const animals: Animal[] = [
      "cat",
      "puppy",
      "bear",
      "rabbit",
      "puppy",
      "panda",
      "chick",
      "puppy",
      "cat",
    ];
    return (
      <div className="onboarding-visual">
        <div className="onboarding-board">
          {animals.map((animal, index) => (
            <div className={index === 4 || index === 7 ? "moving" : ""} key={`${animal}-${index}`}>
              <img {...tileImg[animal]} sizes="56px" alt="" draggable={false} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <div className="onboarding-visual">
        <div className="combo-demo">
          <div>
            <strong>4콤보</strong>
          </div>
          <div className="combo-demo-meter">
            <i />
          </div>
          <b>피버 시작!</b>
        </div>
      </div>
    );
  }

  return (
    <div className="onboarding-visual">
      <div className="special-demo">
        {(
          [
            ["cat", "smile", "4개를 이으면"],
            ["panda", "rainbow", "5개를 이으면"],
            ["bear", "bomb", "레벨 3부터"],
          ] as const
        ).map(([animal, special, label]) => (
          <div key={special}>
            <div className={`tile-body ${special}`}>
              <img {...tileImg[animal]} sizes="72px" alt="" draggable={false} />
              <SpecialMark special={special} />
            </div>
            <strong>{label}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
