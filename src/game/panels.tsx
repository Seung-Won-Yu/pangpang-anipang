import { useEffect, useRef } from "react";
import type { RivalLevel } from "@shared/versus";
import { Art } from "./ArtIcon";
import { Icon } from "./icons";
import { CollectionPanel } from "./menu/CollectionPanel";
import { DailyPanel } from "./menu/DailyPanel";
import { PassPanel } from "./menu/PassPanel";
import { ProfilePanel } from "./menu/ProfilePanel";
import { ShopPanel } from "./menu/ShopPanel";
import { SocialPanel } from "./menu/SocialPanel";
import { WorldPanel } from "./menu/WorldPanel";
import { type Notice, Toast } from "./menu/parts";
import { RollingNumber } from "./numbers";
import { formatNumber, type LobbyRoute } from "./rules";
import { SOCIAL_LABEL } from "./tabs";
import type { PlayerStore } from "./usePlayer";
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
  store,
  rewards,
  today,
  hearts,
  social,
  notice,
  canStart,
  onBack,
  onPlayStage,
  onNotify,
  onOpenShop,
  onStartVersus,
}: {
  route: Exclude<LobbyRoute, "home">;
  store: PlayerStore;
  rewards: Rewards;
  today: string;
  hearts: number;
  social: Social;
  notice: Notice;
  canStart: boolean;
  onBack: () => void;
  onPlayStage: (stage: number) => void;
  onNotify: (text: string) => void;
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

  const { player } = store;
  const { status } = rewards;
  const stars = player?.profile.stars ?? 0;

  return (
    <>
      <header className="meta-head">
        <button type="button" className="meta-back" onClick={onBack} aria-label="로비로 돌아가기">
          <Icon name="back" />
        </button>
        <h1 ref={heading} tabIndex={-1}>
          {TITLE[route]}
        </h1>
        <span
          className="purse num"
          data-purse
          role="img"
          aria-label={`가진 별 ${formatNumber(stars)}개`}
        >
          <Art name="star" size={36} />
          <RollingNumber value={stars} from={stars} ms={500} />
        </span>
      </header>

      <div className="meta-scroll" key={route}>
        <div className={`meta-panel ${route}`}>
          {!player || !status ? (
            <p className="quiet">기록을 불러오고 있어요.</p>
          ) : route === "profile" ? (
            <ProfilePanel
              profile={player.profile}
              onRename={(nickname) => rewards.rename(nickname)}
            />
          ) : route === "world" ? (
            <WorldPanel
              profile={player.profile}
              progress={player.records.stages}
              hearts={hearts}
              canStart={canStart}
              onPlay={onPlayStage}
              onOpenShop={onOpenShop}
              onNotify={onNotify}
            />
          ) : route === "daily" ? (
            <DailyPanel
              profile={player.profile}
              status={status}
              today={today}
              onClaimDaily={() => void rewards.claimCheckin()}
              onClaimWeekly={(id) => void rewards.claimWeekly(id)}
            />
          ) : route === "pass" ? (
            <PassPanel
              status={status.pass}
              profile={player.profile}
              onClaimReward={(level, track) => void rewards.claimPass(level, track)}
              onOpenShop={onOpenShop}
            />
          ) : route === "shop" ? (
            <ShopPanel
              profile={player.profile}
              hearts={hearts}
              onPurchase={(item) => void rewards.buy(item)}
            />
          ) : route === "social" ? (
            <SocialPanel
              player={player}
              social={social}
              hearts={hearts}
              canStart={canStart}
              onOpenShop={onOpenShop}
              onNotify={onNotify}
              onStartVersus={onStartVersus}
            />
          ) : (
            <CollectionPanel
              player={player}
              status={status}
              today={today}
              onSetMain={(animal) => void rewards.chooseMain(animal)}
              onLevelUp={(character) => void rewards.levelUp(character)}
              onClaimGathered={(animal) => void rewards.claimGathered(animal)}
              onPickCloth={(cloth) => void rewards.pickCloth(cloth)}
              onChangeOutfit={(animal) => void rewards.changeOutfit(animal)}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>

      <Toast notice={notice} />
    </>
  );
}
