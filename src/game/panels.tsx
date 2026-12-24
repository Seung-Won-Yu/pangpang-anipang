import { useEffect, useRef } from "react";
import { ownedCloths } from "@/lib/dolls";
import type { PlayerProfile, PlayerStats } from "@/lib/player";
import type { Rival, RivalLevel } from "@/lib/versus";
import { Art } from "./ArtIcon";
import { RollingNumber } from "./PlayScreen";
import type { Animal } from "./engine";
import { Icon } from "./icons";
import { CollectionPanel } from "./menu/CollectionPanel";
import { DailyPanel, type Quest } from "./menu/DailyPanel";
import { PassPanel } from "./menu/PassPanel";
import { ProfilePanel } from "./menu/ProfilePanel";
import { ShopPanel } from "./menu/ShopPanel";
import { SocialPanel } from "./menu/SocialPanel";
import { WorldPanel } from "./menu/WorldPanel";
import { type Notice, Toast } from "./menu/parts";
import { formatNumber, type LobbyRoute } from "./rules";
import { SOCIAL_LABEL } from "./tabs";
import type { Rewards } from "./useRewards";
import type { Social } from "./useSocial";
import "./panels.css";

const TITLE: Record<Exclude<LobbyRoute, "home">, string> = {
  profile: "프로필",
  world: "월드",
  daily: "출석",
  pass: "패스",
  shop: "상점",
  collection: "도감",
  social: SOCIAL_LABEL,
};

export function LobbyMetaScreen({
  route,
  player,
  stars,
  hearts,
  heartWait,
  quest,
  mainCharacter,
  nickname,
  rewards,
  profileStats,
  profileStatsLoading,
  social,
  rivals,
  versusStarting,
  notice,
  canStart,
  onBack,
  onPlayStage,
  onNotify,
  onNicknameChange,
  onSaveNickname,
  onOpenShop,
  onStartVersus,
}: {
  route: Exclude<LobbyRoute, "home">;
  player: PlayerProfile | null;
  stars: number;
  hearts: number;
  /** 다음 하트까지 남은 시간. 가득이면 없다 */
  heartWait: string | null;
  /** 오늘의 도전 */
  quest: Quest;
  mainCharacter: Animal;
  nickname: string;
  rewards: Rewards;
  profileStats: PlayerStats | null;
  profileStatsLoading: boolean;
  social: Social;
  rivals: Rival[];
  versusStarting: boolean;
  notice: Notice;
  canStart: boolean;
  onBack: () => void;
  onPlayStage: (stage: number) => void;
  onNotify: (text: string) => void;
  onNicknameChange: (value: string) => void;
  onSaveNickname: () => void;
  onOpenShop: () => void;
  onStartVersus: (level?: RivalLevel) => void;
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
        <span className="purse num" data-purse aria-label={`가진 별 ${formatNumber(stars)}개`}>
          <Art name="star" size={36} />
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
              progress={rewards.stages}
              mainCharacter={mainCharacter}
              hearts={hearts}
              heartWait={heartWait}
              canStart={canStart}
              onPlay={onPlayStage}
              onOpenShop={onOpenShop}
              onNotify={onNotify}
            />
          )}
          {route === "daily" && (
            <DailyPanel
              status={rewards.checkin}
              quest={quest}
              weeklyStatus={rewards.weekly}
              mainCharacter={mainCharacter}
              ready={Boolean(player)}
              onClaimDaily={() => void rewards.claimCheckin()}
              onClaimWeeklyMission={(id) => void rewards.claimWeekly(id)}
            />
          )}
          {route === "pass" && (
            <PassPanel
              status={rewards.pass}
              mainCharacter={mainCharacter}
              ready={Boolean(player)}
              onClaimReward={(level, track) => void rewards.claimPass(level, track)}
              onOpenShop={onOpenShop}
            />
          )}
          {route === "shop" && (
            <ShopPanel
              items={rewards.shopItems}
              player={player}
              stars={stars}
              hearts={hearts}
              heartWait={heartWait}
              onPurchaseItem={(item) => void rewards.buy(item)}
              onClaimAdReward={() => void rewards.watchAd()}
            />
          )}
          {route === "social" && (
            <SocialPanel
              social={social}
              rivals={rivals}
              currentUserId={player?.uid ?? ""}
              mainCharacter={mainCharacter}
              hearts={hearts}
              heartWait={heartWait}
              onOpenShop={onOpenShop}
              canStart={canStart}
              versusStarting={versusStarting}
              onNotify={onNotify}
              onStartVersus={onStartVersus}
            />
          )}
          {route === "collection" && player && rewards.dolls && rewards.dex.length > 0 && (
            <CollectionPanel
              dolls={rewards.dolls}
              cloths={ownedCloths(rewards.dolls, player)}
              characters={rewards.dex}
              pass={rewards.pass}
              mainCharacter={mainCharacter}
              stars={stars}
              onSetMainCharacter={(animal) => void rewards.chooseMain(animal)}
              onLevelUpCharacter={(character) => void rewards.levelUp(character)}
              onClaimGathered={(animal) => void rewards.claimGathered(animal)}
              onPickCloth={rewards.pickCloth}
              onChangeOutfit={rewards.changeOutfit}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>

      <Toast notice={notice} />
    </>
  );
}
