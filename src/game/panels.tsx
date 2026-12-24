import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  CharacterDexEntry,
  DailyCheckinStatus,
  SeasonPassReward,
  SeasonPassStatus,
  SeasonPassTier,
  SeasonPassTrack,
  ShopItem,
  StageProgress,
  WeeklyMissionStatus,
} from "@/lib/liveOps";
import {
  MAX_CHARACTER_LEVEL,
  MAX_HEARTS,
  type CharacterId,
  type PlayerProfile,
  type PlayerStats,
} from "@/lib/player";
import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import { STAGE_STAR_REWARD } from "@/lib/liveOps";
import { bodyImg, capsuleImg, joyImg, tileImg } from "./art";
import type { Animal } from "./engine";
import { STAGE_COUNT, stageGoals } from "./goals";
import { Icon, type IconName } from "./icons";
import { RollingNumber } from "./PlayScreen";
import {
  OWNED_PER_RUN,
  XP_PER_LEVEL,
  accountProviderLabels,
  characterLevelCost,
  formatNumber,
  perkGrowth,
  vipStatusLabel,
  type LobbyRoute,
} from "./rules";
import type { Social } from "./useSocial";
import { WorldMap } from "./WorldMap";
import "./panels.css";

const RARITY: Record<CharacterDexEntry["rarity"], string> = {
  COMMON: "일반",
  RARE: "희귀",
  EPIC: "특급",
};
const TIER: Record<PlayerStats["tier"], string> = {
  BRONZE: "브론즈",
  SILVER: "실버",
  GOLD: "골드",
  PLATINUM: "플래티넘",
  DIAMOND: "다이아몬드",
};
const TITLE: Record<Exclude<LobbyRoute, "home">, string> = {
  profile: "프로필",
  world: "월드",
  daily: "출석",
  pass: "패스",
  shop: "상점",
  collection: "도감",
  social: "친구",
};

/* ---- 화면들이 함께 쓰는 조각 ---- */

type ItemKind =
  | "star"
  | "coin"
  | "heart"
  | "hint"
  | "shuffle"
  | "timePlus"
  | "hammer"
  | "ticket"
  | "crown"
  | "gift"
  | "trophy";
const ITEM_ICON: Record<ItemKind, IconName> = {
  star: "star",
  coin: "coin",
  heart: "heart",
  hint: "bulb",
  shuffle: "shuffle",
  timePlus: "clock",
  hammer: "hammer",
  ticket: "ticket",
  crown: "crown",
  gift: "gift",
  trophy: "trophy",
};

/** 게임 조작판과 같은 누름 단추 모양의 아이템 그림. */
function Item({ kind, count }: { kind: ItemKind; count?: number }) {
  return (
    <span className={`item ${kind}`} aria-hidden={count === undefined}>
      <Icon name={ITEM_ICON[kind]} />
      {count !== undefined && <em className="num">{count}</em>}
    </span>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="price num" aria-label={`별 ${formatNumber(value)}개`}>
      <Icon name="star" size={18} />
      {formatNumber(value)}
    </span>
  );
}

/** 턱 위에 서 있는 동물과 그 화면의 한마디. */
function Pose({
  animal,
  title,
  note,
  calm,
  prize,
}: {
  animal: Animal;
  title: string;
  note?: string;
  calm?: boolean;
  /** 옆에 놓인 캡슐 속 동물 */
  prize?: Animal;
}) {
  return (
    <div className={`pose ${prize ? "with-prize" : ""}`}>
      <img key={animal} src={(calm ? bodyImg : joyImg)[animal]} alt="" draggable={false} />
      {prize && (
        <img
          className="pose-prize"
          src={capsuleImg[prize]}
          alt=""
          loading="lazy"
          draggable={false}
        />
      )}
      <div>
        <strong className={`pose-title num ${title.length > 6 ? "long" : ""}`}>{title}</strong>
        {note && <p className="num">{note}</p>}
      </div>
    </div>
  );
}

function Layout({ stage, children }: { stage: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="meta-stage">{stage}</div>
      <div className="meta-sheet shelf">{children}</div>
    </>
  );
}

function Group({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="group">
      <div className="group-head">
        <h2>{title}</h2>
        {note && <span className="num">{note}</span>}
      </div>
      {children}
    </section>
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

function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="bar level"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value * 100)}
    >
      <i style={{ transform: `scaleX(${Math.min(1, value)})` }} />
    </div>
  );
}

const submit = (run: () => void) => (event: FormEvent) => {
  event.preventDefault();
  run();
};

export interface Notice {
  id: number;
  text: string;
}

/** 방금 한 일의 결과. 스크롤 위치와 상관없이 늘 같은 자리에 잠깐 뜬다. */
function Toast({ notice }: { notice: Notice }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    if (!notice.text) return;
    ref.current?.animate({ scale: ["0.94", "1"] }, { duration: 180, easing: "ease-out" });
    const timer = window.setTimeout(() => setSeen(notice.id), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <p
      ref={ref}
      className="meta-toast"
      role="status"
      data-on={Boolean(notice.text) && seen !== notice.id}
    >
      {notice.text}
    </p>
  );
}

export function LobbyMetaScreen({
  route,
  player,
  stars,
  hearts,
  mainCharacter,
  nickname,
  shopItems,
  dailyStatus,
  weeklyMissionStatus,
  seasonPassStatus,
  stageProgress,
  profileStats,
  profileStatsLoading,
  social,
  versusStarting,
  characterDex,
  notice,
  canStart,
  onBack,
  onPlayStage,
  onNotify,
  onNicknameChange,
  onSaveNickname,
  onClaimDaily,
  onClaimWeeklyMission,
  onClaimPassReward,
  onOpenShop,
  onPurchaseItem,
  onClaimAdReward,
  onSetMainCharacter,
  onLevelUpCharacter,
  onStartVersus,
}: {
  route: Exclude<LobbyRoute, "home">;
  player: PlayerProfile | null;
  stars: number;
  hearts: number;
  mainCharacter: Animal;
  nickname: string;
  shopItems: ShopItem[];
  dailyStatus: DailyCheckinStatus | null;
  weeklyMissionStatus: WeeklyMissionStatus | null;
  seasonPassStatus: SeasonPassStatus | null;
  stageProgress: StageProgress | null;
  profileStats: PlayerStats | null;
  profileStatsLoading: boolean;
  social: Social;
  versusStarting: boolean;
  characterDex: CharacterDexEntry[];
  notice: Notice;
  canStart: boolean;
  onBack: () => void;
  onPlayStage: (stage: number) => void;
  onNotify: (text: string) => void;
  onNicknameChange: (value: string) => void;
  onSaveNickname: () => void;
  onClaimDaily: () => void;
  onClaimWeeklyMission: (missionId: string) => void;
  onClaimPassReward: (level: number, track: SeasonPassTrack) => void;
  onOpenShop: () => void;
  onPurchaseItem: (item: ShopItem) => void;
  onClaimAdReward: () => void;
  onSetMainCharacter: (animal: CharacterId) => void;
  onLevelUpCharacter: (character: CharacterDexEntry) => void;
  onStartVersus: () => void;
}) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) onBack();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onBack]);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current!.focus({ preventScroll: true }), [route]);

  return (
    <>
      <header className="meta-head">
        <button type="button" className="meta-back" onClick={onBack} aria-label="로비로 돌아가기">
          <Icon name="back" />
        </button>
        <h1 ref={heading} tabIndex={-1}>
          {TITLE[route]}
        </h1>
        <span className="meta-stars num" aria-label={`가진 별 ${formatNumber(stars)}개`}>
          <Icon name="star" size={18} />
          <RollingNumber value={stars} from={stars} ms={500} />
        </span>
      </header>

      <div className="meta-scroll" key={route}>
        <div className={`meta-panel ${route}`}>
          {route === "profile" && (
            <ProfilePanel
              player={player}
              stats={profileStats}
              loading={profileStatsLoading}
              nickname={nickname}
              onNicknameChange={onNicknameChange}
              onSaveNickname={onSaveNickname}
            />
          )}
          {route === "world" && (
            <WorldPanel
              progress={stageProgress}
              mainCharacter={mainCharacter}
              hearts={hearts}
              canStart={canStart}
              onPlay={onPlayStage}
            />
          )}
          {route === "daily" && (
            <DailyPanel
              status={dailyStatus}
              weeklyStatus={weeklyMissionStatus}
              mainCharacter={mainCharacter}
              ready={Boolean(player)}
              onClaimDaily={onClaimDaily}
              onClaimWeeklyMission={onClaimWeeklyMission}
            />
          )}
          {route === "pass" && (
            <PassPanel
              status={seasonPassStatus}
              mainCharacter={mainCharacter}
              ready={Boolean(player)}
              onClaimReward={onClaimPassReward}
              onOpenShop={onOpenShop}
            />
          )}
          {route === "shop" && (
            <ShopPanel
              items={shopItems}
              player={player}
              stars={stars}
              hearts={hearts}
              onPurchaseItem={onPurchaseItem}
              onClaimAdReward={onClaimAdReward}
            />
          )}
          {route === "social" && (
            <SocialPanel
              social={social}
              currentUserId={player?.uid ?? ""}
              mainCharacter={mainCharacter}
              hearts={hearts}
              canStart={canStart}
              versusStarting={versusStarting}
              onNotify={onNotify}
              onStartVersus={onStartVersus}
            />
          )}
          {route === "collection" && characterDex.length > 0 && (
            <CollectionPanel
              characters={characterDex}
              pass={seasonPassStatus}
              mainCharacter={mainCharacter}
              stars={stars}
              onSetMainCharacter={onSetMainCharacter}
              onLevelUpCharacter={onLevelUpCharacter}
            />
          )}
        </div>
      </div>

      <Toast notice={notice} />
    </>
  );
}

/* ---- 프로필 ---- */

function ProfilePanel({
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
    { name: "스페셜 마스터", kind: "crown", value: stats.totalSpecials, goal: 20 },
  ] as const;
  const vip = (player?.vipUntil ?? 0) > Date.now();

  return (
    <Layout
      stage={
        <Pose
          calm
          animal={stats.mainCharacter}
          title={stats.nickname}
          note={`${accountProviderLabels[stats.authProvider] ?? "게스트"} · ${TIER[stats.tier]} · RP ${formatNumber(stats.rp)}`}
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
          <Fact label="터진 매치" value={formatNumber(stats.totalMatches)} />
          <Fact label="특수 발동" value={formatNumber(stats.totalSpecials)} />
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

/* ---- 월드 ---- */

function WorldPanel({
  progress,
  mainCharacter,
  hearts,
  canStart,
  onPlay,
}: {
  progress: StageProgress | null;
  mainCharacter: Animal;
  hearts: number;
  canStart: boolean;
  onPlay: (stage: number) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const stage = picked ?? Math.min(progress?.currentStage ?? 1, STAGE_COUNT);
  const stars = progress?.stars[String(stage)] ?? 0;
  const total = Object.values(progress?.stars ?? {}).reduce((sum, value) => sum + value, 0);

  return (
    <Layout
      stage={
        <WorldMap
          progress={progress}
          animal={mainCharacter}
          selected={stage}
          onSelect={setPicked}
        />
      }
    >
      <Group title={`스테이지 ${stage}`} note={`모은 별 ${total} / ${STAGE_COUNT * 3}`}>
        <ol className="stage-goals" aria-label="별을 받는 점수">
          {stageGoals(stage).map((goal, i) => (
            <li key={goal} className={i < stars ? "on" : ""}>
              <span role="img" aria-label={`별 ${i + 1}개${i < stars ? ", 땄어요" : ""}`}>
                {Array.from({ length: i + 1 }, (_, n) => (
                  <Icon key={n} name="star" size={18} />
                ))}
              </span>
              <strong className="num">{formatNumber(goal)}</strong>
            </li>
          ))}
        </ol>
        <p className="quiet num">
          {stars < 3
            ? `별을 새로 딸 때마다 보상으로 별 ${STAGE_STAR_REWARD}개를 받아요.`
            : "별을 모두 딴 스테이지예요."}
        </p>
      </Group>
      <div className="actions one">
        <button
          type="button"
          className="btn-primary"
          onClick={() => onPlay(stage)}
          disabled={!canStart}
        >
          {hearts > 0 ? (stars > 0 ? "다시 도전" : "도전") : "하트 없음"}
        </button>
      </div>
    </Layout>
  );
}

/* ---- 출석 ---- */

function DailyPanel({
  status,
  weeklyStatus,
  mainCharacter,
  ready,
  onClaimDaily,
  onClaimWeeklyMission,
}: {
  status: DailyCheckinStatus | null;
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
              <Icon name={done ? "check" : "star"} />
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

/* ---- 패스 ---- */

function PassPanel({
  status,
  mainCharacter,
  ready,
  onClaimReward,
  onOpenShop,
}: {
  status: SeasonPassStatus | null;
  mainCharacter: Animal;
  ready: boolean;
  onClaimReward: (level: number, track: SeasonPassTrack) => void;
  onOpenShop: () => void;
}) {
  if (!status) {
    return (
      <Layout stage={<Pose animal={mainCharacter} title="패스" />}>
        <p className="quiet">패스를 불러오고 있어요.</p>
      </Layout>
    );
  }
  const last = status.currentLevel >= status.tiers.length;

  return (
    <Layout
      stage={
        <Pose
          animal={mainCharacter}
          title={`레벨 ${status.currentLevel}`}
          note={status.season.title}
          prize={status.tiers.find((tier) => tier.premium.character)?.premium.character}
        />
      }
    >
      <Group
        title={last ? "마지막 레벨이에요" : "다음 레벨까지"}
        note={last ? undefined : `${status.xp} / ${status.xpToNext}`}
      >
        <Meter value={status.xp / status.xpToNext} label="패스 경험치" />
      </Group>

      <div className="pass">
        <div className="pass-head">
          <h2>무료</h2>
          <h2>프리미엄</h2>
          {!status.premium && (
            <button type="button" className="btn-text" onClick={onOpenShop}>
              열기
            </button>
          )}
        </div>
        <ol>
          {status.tiers.map((tier) => (
            <li
              className={`pass-tier ${tier.unlocked ? "reached" : ""} ${
                tier.level < status.currentLevel ? "passed" : ""
              }`}
              key={tier.level}
            >
              <b className="num" aria-label={`레벨 ${tier.level}`}>
                {tier.level}
              </b>
              {(["free", "premium"] as const).map((track) => (
                <PassReward
                  key={track}
                  tier={tier}
                  track={track}
                  open={tier.unlocked && (track === "free" || status.premium)}
                  ready={ready}
                  onClaim={() => onClaimReward(tier.level, track)}
                />
              ))}
            </li>
          ))}
        </ol>
      </div>
    </Layout>
  );
}

function RewardArt({ reward }: { reward: SeasonPassReward }) {
  if (reward.character) {
    return (
      <img className="item" {...tileImg[reward.character]} sizes="44px" alt="" draggable={false} />
    );
  }
  const booster = Object.keys(reward.inventory ?? {})[0] as ItemKind | undefined;
  return (
    <Item
      kind={
        booster ??
        (reward.stars ? "star" : reward.coins ? "coin" : reward.hearts ? "heart" : "gift")
      }
    />
  );
}

function PassReward({
  tier,
  track,
  open,
  ready,
  onClaim,
}: {
  tier: SeasonPassTier;
  track: SeasonPassTrack;
  open: boolean;
  ready: boolean;
  onClaim: () => void;
}) {
  const claimed = tier.claimed[track];
  const reward = tier[track];
  return (
    <button
      type="button"
      className={`pass-reward ${claimed ? "claimed" : open ? "open" : ""}`}
      onClick={onClaim}
      disabled={!ready || claimed || !open}
    >
      <RewardArt reward={reward} />
      <span>
        <strong>{reward.label}</strong>
        <small>
          {claimed ? (
            "받음"
          ) : open ? (
            "받기"
          ) : (
            <>
              <Icon name="lock" size={14} />
              잠김
            </>
          )}
        </small>
      </span>
    </button>
  );
}

/* ---- 상점 ---- */

const OWNED_ITEMS = [
  ["hint", "힌트"],
  ["shuffle", "섞기"],
  ["timePlus", "3초 더"],
  ["hammer", "해머"],
] as const;

function shopItemKind(item: ShopItem): ItemKind {
  if (item.category === "hearts") return "heart";
  if (item.id.startsWith("shuffle")) return "shuffle";
  if (item.id.startsWith("time")) return "timePlus";
  if (item.id.startsWith("hammer")) return "hammer";
  if (item.category === "boosters") return "hint";
  if (item.id.startsWith("vip")) return "crown";
  if (item.id.startsWith("season")) return "ticket";
  return "gift";
}

function ShopPanel({
  items,
  player,
  stars,
  hearts,
  onPurchaseItem,
  onClaimAdReward,
}: {
  items: ShopItem[];
  player: PlayerProfile | null;
  stars: number;
  hearts: number;
  onPurchaseItem: (item: ShopItem) => void;
  onClaimAdReward: () => void;
}) {
  const full = hearts >= MAX_HEARTS;
  const paid = items.filter((item) => item.currency === "iap");
  const inGame = items.filter((item) => item.currency !== "iap");
  const heartItems = inGame.filter((item) => item.category === "hearts");
  const helpItems = inGame.filter((item) => item.category !== "hearts");
  const vip = (player?.vipUntil ?? 0) > Date.now();

  const row = (item: ShopItem) => {
    const blocked = item.category === "hearts" && full;
    return (
      <li className="row shop-row" key={item.id}>
        <Item kind={shopItemKind(item)} />
        <div className="row-text">
          <strong>
            {item.name}
            {item.tag && <em>{item.tag}</em>}
          </strong>
          <small>
            {item.id.startsWith("vip") && vip ? vipStatusLabel(player?.vipUntil) : item.desc}
          </small>
        </div>
        <button
          type="button"
          className={
            item.currency !== "iap" && stars >= item.price ? "btn-small" : "btn-small soft"
          }
          onClick={() => onPurchaseItem(item)}
          disabled={!player || blocked}
          aria-label={`${item.name} 사기`}
        >
          {blocked ? (
            "가득"
          ) : item.currency === "stars" ? (
            <Stars value={item.price} />
          ) : (
            <span className="num">
              {item.currency === "iap" ? "₩" : "코인 "}
              {formatNumber(item.price)}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <Layout
      stage={
        <div className="shop-window">
          <img
            src={pileWide1440}
            srcSet={`${pileWide1440} 1440w, ${pileWide} 2200w`}
            sizes="(min-width: 640px) 70vw, 100vw"
            alt=""
            draggable={false}
          />
          <strong className="pose-title">어서 와요</strong>
        </div>
      }
    >
      <Group title="가진 도움 아이템" note={`종류마다 한 판에 ${OWNED_PER_RUN}개까지`}>
        <ul className="shop-owned">
          {OWNED_ITEMS.map(([key, label]) => (
            <li key={key} className={player?.inventory[key] ? "" : "none"}>
              <Item kind={key} count={player?.inventory[key] ?? 0} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Group>

      <Group title="도움 아이템">
        <ul className="rows">{helpItems.map(row)}</ul>
      </Group>

      <Group title="하트" note={`${hearts} / ${MAX_HEARTS}`}>
        <ul className="rows">
          {heartItems.map(row)}
          <li className="row ad-reward-row">
            <Item kind="heart" />
            <div className="row-text">
              <strong>광고 보고 하트 받기</strong>
              <small>하트 1개를 채워요</small>
            </div>
            <button
              type="button"
              className="btn-small soft"
              onClick={onClaimAdReward}
              disabled={!player || full}
            >
              {full ? "가득" : "보기"}
            </button>
          </li>
        </ul>
      </Group>

      {paid.length > 0 && (
        <Group title="스토어 상품">
          <ul className="rows">{paid.map(row)}</ul>
        </Group>
      )}
    </Layout>
  );
}

/* ---- 친구 ---- */

function SocialPanel({
  social,
  currentUserId,
  mainCharacter,
  hearts,
  canStart,
  versusStarting,
  onNotify,
  onStartVersus,
}: {
  social: Social;
  currentUserId: string;
  mainCharacter: Animal;
  hearts: number;
  canStart: boolean;
  versusStarting: boolean;
  onNotify: (text: string) => void;
  onStartVersus: () => void;
}) {
  const { code, friends, loading } = social;
  const [managing, setManaging] = useState("");
  const rival = mainCharacter === "cat" ? "puppy" : "cat";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify("친구 코드를 복사했어요.");
    } catch {
      onNotify("복사하지 못했어요. 코드를 길게 눌러 복사해 주세요.");
    }
  };

  return (
    <Layout
      stage={
        <div className="versus-stage" aria-hidden="true">
          <img src={bodyImg[mainCharacter]} alt="" draggable={false} />
          <strong>VS</strong>
          <img src={bodyImg[rival]} alt="" draggable={false} />
        </div>
      }
    >
      <div className="group versus-entry-card">
        <div className="group-head">
          <h2>라이벌 대전</h2>
          <span>이기면 RP가 올라요</span>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={onStartVersus}
          disabled={!canStart || versusStarting}
        >
          {versusStarting ? "상대를 찾는 중" : hearts > 0 ? "대전 찾기" : "하트 없음"}
        </button>
      </div>

      <Group title="친구" note={loading ? "확인 중" : `${friends.length}명`}>
        <div className="my-code">
          <span>내 코드</span>
          <strong>{code || "······"}</strong>
          <button
            type="button"
            className="btn-small soft"
            onClick={() => void copy()}
            disabled={!code}
          >
            <Icon name="copy" size={18} />
            복사
          </button>
        </div>
        <form className="field-row" onSubmit={submit(social.invite)}>
          <input
            value={social.friendInput}
            maxLength={6}
            onChange={(event) => social.setFriendInput(event.target.value)}
            placeholder="친구 코드 6자리"
            aria-label="친구 코드"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <button type="submit" disabled={loading || social.friendInput.length !== 6}>
            추가
          </button>
        </form>
        {friends.length > 0 && (
          <ul className="rows">
            {friends.map((friend) => (
              <li className="row friend-row" key={friend.id}>
                <span className="avatar">
                  <img {...tileImg[friend.animal]} sizes="48px" alt="" draggable={false} />
                  {friend.isOnline && <i aria-label="접속 중" />}
                </span>
                <div className="row-text">
                  <strong>{friend.nickname}</strong>
                  <small className="num">최고 {formatNumber(friend.bestScore)}</small>
                </div>
                <button
                  type="button"
                  className="icon-quiet"
                  aria-label={`${friend.nickname} 관리`}
                  aria-expanded={managing === friend.id}
                  onClick={() => setManaging(managing === friend.id ? "" : friend.id)}
                >
                  <Icon name="more" />
                </button>
                {managing === friend.id && (
                  <div className="friend-actions">
                    <button
                      type="button"
                      onClick={() => void social.report(friend.id)}
                      disabled={loading}
                    >
                      신고
                    </button>
                    <AskAgain
                      label="차단"
                      again="정말 차단"
                      disabled={loading}
                      onConfirm={() => void social.block(friend.id)}
                    />
                    <AskAgain
                      label="삭제"
                      again="정말 삭제"
                      disabled={loading}
                      onConfirm={() => void social.remove(friend.id)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Group>

      <GuildGroup social={social} currentUserId={currentUserId} />
    </Layout>
  );
}

/** 되돌릴 수 없는 일은 한 번 더 눌러야 한다. 3초 안에 누르지 않으면 원래대로 돌아간다. */
function AskAgain({
  label,
  again,
  className = "",
  disabled,
  onConfirm,
}: {
  label: string;
  again: string;
  className?: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 3000);
    return () => window.clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      className={`${className} ${asking ? "asking" : ""}`}
      disabled={disabled}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
    >
      {asking ? again : label}
    </button>
  );
}

/* ---- 길드 ---- */

function GuildGroup({ social, currentUserId }: { social: Social; currentUserId: string }) {
  const { guild: state, loading } = social;
  const guild = state?.guild ?? null;
  const boss = state?.boss ?? guild?.boss ?? null;
  const canManageMembers = Boolean(guild && currentUserId && guild.ownerId === currentUserId);
  const bossProgress = boss
    ? Math.min(100, Math.round(((boss.hpMax - boss.hp) / boss.hpMax) * 100))
    : 0;

  if (!guild) {
    return (
      <Group title="길드" note="함께 주간 보스를 잡아요">
        <form className="field-row" onSubmit={submit(social.createGuild)}>
          <input
            value={social.guildName}
            maxLength={16}
            onChange={(event) => social.setGuildName(event.target.value)}
            placeholder="새 길드 이름"
            aria-label="새 길드 이름"
            autoComplete="off"
            enterKeyHint="done"
          />
          <button type="submit" disabled={loading || social.guildName.trim().length < 2}>
            만들기
          </button>
        </form>
        <form className="field-row" onSubmit={submit(social.joinGuild)}>
          <input
            value={social.guildId}
            maxLength={32}
            onChange={(event) => social.setGuildId(event.target.value)}
            placeholder="길드 ID"
            aria-label="길드 ID"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <button type="submit" disabled={loading || !social.guildId}>
            가입
          </button>
        </form>
      </Group>
    );
  }

  return (
    <Group title={guild.name} note={`레벨 ${guild.level} · ${guild.memberCount}명`}>
      <div className="my-code small">
        <span>길드 ID</span>
        <strong>{guild.id}</strong>
        <AskAgain
          className="btn-small soft"
          label="나가기"
          again="정말 나가기"
          disabled={loading}
          onConfirm={() => void social.leaveGuild()}
        />
      </div>
      <div className="row">
        <Item kind="crown" />
        <div className="row-text">
          <strong>레인보우 드래곤</strong>
          <Meter value={bossProgress / 100} label="보스 공격 진행" />
          <small className="num">
            이번 주 {formatNumber(guild.weeklyScore)} · 남은 HP {formatNumber(boss?.hp ?? 0)}
          </small>
        </div>
        <span className="num">{bossProgress}%</span>
      </div>
      <ul className="rows">
        {(state?.members ?? []).slice(0, 4).map((member) => (
          <li className="row" key={member.id}>
            <span className="avatar">
              <img {...tileImg[member.animal]} sizes="48px" alt="" draggable={false} />
            </span>
            <div className="row-text">
              <strong>{member.nickname}</strong>
              <small className="num">
                {member.role === "leader" ? "길드장" : "멤버"} · 기여{" "}
                {formatNumber(member.weeklyContribution)}
              </small>
            </div>
            {canManageMembers && member.id !== currentUserId && (
              <AskAgain
                className="btn-small soft"
                label="내보내기"
                again="정말 내보내기"
                disabled={loading}
                onConfirm={() => void social.kick(member.id)}
              />
            )}
          </li>
        ))}
      </ul>
    </Group>
  );
}

/* ---- 도감 ---- */

function CollectionPanel({
  characters,
  pass,
  mainCharacter,
  stars,
  onSetMainCharacter,
  onLevelUpCharacter,
}: {
  characters: CharacterDexEntry[];
  pass: SeasonPassStatus | null;
  mainCharacter: Animal;
  stars: number;
  onSetMainCharacter: (animal: CharacterId) => void;
  onLevelUpCharacter: (character: CharacterDexEntry) => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      characters.findIndex((item) => item.animal === mainCharacter),
    ),
  );
  const track = useRef<HTMLDivElement>(null);
  /** 아래 그림을 눌러 넘기는 동안에는 지나치는 동물을 고르지 않는다 */
  const heading = useRef<number | null>(null);

  useLayoutEffect(() => {
    track.current!.scrollLeft = index * track.current!.clientWidth;
    // 처음 열 때 대표 동물 자리에서 시작한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrolled = () => {
    const { scrollLeft, clientWidth } = track.current!;
    const at = Math.round(scrollLeft / clientWidth);
    if (heading.current !== null) {
      if (heading.current === at) heading.current = null;
      return;
    }
    if (at !== index && characters[at]) setIndex(at);
  };
  const pick = (next: number) => {
    heading.current = next === index ? null : next;
    setIndex(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.current!.scrollTo({
      left: next * track.current!.clientWidth,
      behavior: still ? "auto" : "smooth",
    });
  };

  const character = characters[index];
  const isMain = character.animal === mainCharacter;
  const cost = characterLevelCost(character);
  const growth = perkGrowth(character.animal, character.level);
  const topLevel = character.level >= MAX_CHARACTER_LEVEL;
  const { unlock } = character;
  const passTier = pass?.tiers.find((tier) => tier.premium.character === character.animal);

  return (
    <Layout
      stage={
        <>
          <div
            ref={track}
            className="dex-track"
            onScroll={scrolled}
            onPointerDown={() => {
              heading.current = null;
            }}
            tabIndex={-1}
            aria-hidden="true"
          >
            {characters.map((item) => (
              <div key={item.animal} className={item.unlocked ? "" : "locked"}>
                <img
                  src={(item.unlocked ? bodyImg : capsuleImg)[item.animal]}
                  alt=""
                  loading={item === character ? "eager" : "lazy"}
                  draggable={false}
                />
              </div>
            ))}
          </div>
          <strong className="pose-title">{character.name}</strong>
        </>
      }
    >
      <ul className="dex-list" aria-label="동물 고르기">
        {characters.map((item, at) => (
          <li key={item.animal}>
            <button
              type="button"
              className={item.unlocked ? "" : "locked"}
              aria-label={`${item.name}${item.unlocked ? "" : ", 잠김"}`}
              aria-pressed={at === index}
              onClick={() => pick(at)}
            >
              <img {...tileImg[item.animal]} sizes="64px" alt="" draggable={false} />
              {!item.unlocked && <Icon name="lock" size={16} />}
            </button>
          </li>
        ))}
      </ul>

      <div className={`group collection-card ${character.unlocked ? "" : "locked"}`}>
        <div className="group-head">
          <h2>{character.role}</h2>
          <span className="num">
            {RARITY[character.rarity]}
            {character.unlocked && ` · 레벨 ${character.level}`}
          </span>
        </div>
        <p>{character.skill}</p>
        {character.unlocked && (
          <p className="dex-growth num">
            {growth.label} <b>{growth.now}</b>
            {growth.next && <span>다음 레벨 {growth.next}</span>}
          </p>
        )}
        {!character.unlocked && passTier && (
          <p className="quiet">패스 {passTier.level}레벨 프리미엄 보상으로도 만나요</p>
        )}
        {character.plays + character.affinity > 0 && (
          <p className="quiet num">
            함께 {formatNumber(character.plays)}판, 친밀도 {formatNumber(character.affinity)}
          </p>
        )}
      </div>

      {character.unlocked ? (
        <div className="actions even">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSetMainCharacter(character.animal)}
            disabled={isMain}
          >
            {isMain ? "함께하는 중" : "대표로"}
          </button>
          <button
            type="button"
            className={`btn-secondary ${stars >= cost || topLevel ? "" : "short"}`}
            onClick={() => onLevelUpCharacter(character)}
            disabled={topLevel}
          >
            {topLevel ? (
              "가장 높은 레벨"
            ) : (
              <>
                레벨 올리기 <Stars value={cost} />
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="dex-lock">
          <p>
            <Icon name="lock" size={20} />
            {unlock?.label ?? "아직 만날 수 없어요"}
          </p>
          {unlock && (
            <div className="dex-count">
              <Meter value={unlock.value / unlock.goal} label={unlock.label} />
              <span className="num">
                {formatNumber(Math.min(unlock.value, unlock.goal))} / {formatNumber(unlock.goal)}
              </span>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}
