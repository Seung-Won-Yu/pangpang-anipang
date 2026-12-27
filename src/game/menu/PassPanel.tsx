import { useLayoutEffect, useRef } from "react";
import { isOnline } from "@/lib/firebaseConfig";
import type { PlayerProfile } from "@shared/player";
import {
  seasonDaysLeft,
  type SeasonPassReward,
  type SeasonPassStatus,
  type SeasonPassTier,
  type SeasonPassTrack,
} from "@shared/season";
import { passRewardKind } from "../items";
import { tileImg } from "../art";
import { Icon } from "../icons";
import { Item, Pose, Layout, Group, Meter } from "./parts";
import { formatNumber } from "../rules";
import { patchImg } from "../wardrobe";

export function PassPanel({
  status,
  profile,
  onClaimReward,
  onOpenShop,
}: {
  status: SeasonPassStatus;
  profile: PlayerProfile;
  onClaimReward: (level: number, track: SeasonPassTrack) => void;
  onOpenShop: () => void;
}) {
  /** 프리미엄 패스는 앱 마켓에서 사므로 온라인일 때만 보인다 */
  const paid = isOnline(profile);
  // 받을 것이 있으면 그 자리, 없으면 지금 레벨이 보이는 데까지만 내린다
  const here = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => here.current?.scrollIntoView({ block: "nearest" }), []);
  const last = status.currentLevel >= status.tiers.length;
  const focus =
    status.tiers.find((tier) => tier.unlocked && !tier.claimed.free)?.level ?? status.currentLevel;

  return (
    <Layout
      stage={
        <Pose
          animal={profile.mainCharacter}
          title={`레벨 ${status.currentLevel}`}
          note={`${status.season.title}, ${seasonDaysLeft(status.season.endsAt)}일 남았어요`}
        />
      }
    >
      <Group
        title={last ? "마지막 레벨이에요" : "다음 레벨까지"}
        note={last ? undefined : `${formatNumber(status.xp)} / ${formatNumber(status.xpToNext)}`}
      >
        <Meter value={status.xp / status.xpToNext} label="패스 경험치" />
      </Group>

      {!paid && (
        <ol className="pass-grid">
          {status.tiers.map((tier) => (
            <li
              key={tier.level}
              ref={tier.level === focus ? here : undefined}
              className={tier.unlocked ? "reached" : ""}
            >
              <b className="num" role="img" aria-label={`레벨 ${tier.level}`}>
                {tier.level}
              </b>
              <PassReward
                tier={tier}
                track="free"
                open={tier.unlocked}
                onClaim={() => onClaimReward(tier.level, "free")}
              />
            </li>
          ))}
        </ol>
      )}
      {paid && (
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
                <b className="num" role="img" aria-label={`레벨 ${tier.level}`}>
                  {tier.level}
                </b>
                {(["free", "premium"] as const).map((track) => (
                  <PassReward
                    key={track}
                    tier={tier}
                    track={track}
                    open={tier.unlocked && (track === "free" || status.premium)}
                    onClaim={() => onClaimReward(tier.level, track)}
                  />
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Layout>
  );
}

function RewardArt({ reward }: { reward: SeasonPassReward }) {
  if (reward.cosmetic === "gold-board")
    return <img className="patch" src={patchImg("gold")} alt="" />;
  if (reward.character) {
    return (
      <img className="item" {...tileImg[reward.character]} sizes="44px" alt="" draggable={false} />
    );
  }
  return <Item kind={passRewardKind(reward)} />;
}

function PassReward({
  tier,
  track,
  open,
  onClaim,
}: {
  tier: SeasonPassTier;
  track: SeasonPassTrack;
  open: boolean;
  onClaim: () => void;
}) {
  const claimed = tier.claimed[track];
  const reward = tier[track];
  if (!reward) return <span />;
  return (
    <button
      type="button"
      className={`pass-reward ${claimed ? "claimed" : open ? "open" : ""}`}
      onClick={onClaim}
      disabled={claimed || !open}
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
