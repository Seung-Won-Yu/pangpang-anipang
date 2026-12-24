import { useLayoutEffect, useRef } from "react";
import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import {
  seasonDaysLeft,
  type SeasonPassReward,
  type SeasonPassStatus,
  type SeasonPassTier,
  type SeasonPassTrack,
} from "@/lib/liveOps/season";
import { passRewardKind } from "../items";
import { tileImg } from "../art";
import type { Animal } from "../engine";
import { Icon } from "../icons";
import { Item, Pose, Layout, Group, Meter } from "./parts";
import { formatNumber } from "../rules";
import { patchImg } from "../wardrobe";

export function PassPanel({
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
  // 받을 것이 있으면 그 자리, 없으면 지금 레벨이 보이는 데까지만 내린다
  const here = useRef<HTMLLIElement>(null);
  const loaded = Boolean(status);
  useLayoutEffect(() => here.current?.scrollIntoView({ block: "nearest" }), [loaded]);

  if (!status) {
    return (
      <Layout stage={<Pose animal={mainCharacter} title="패스" />}>
        <p className="quiet">패스를 불러오고 있어요.</p>
      </Layout>
    );
  }
  const last = status.currentLevel >= status.tiers.length;
  const focus =
    status.tiers.find((tier) => tier.unlocked && !tier.claimed.free)?.level ?? status.currentLevel;

  return (
    <Layout
      stage={
        <Pose
          animal={mainCharacter}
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

      {!isFirebaseConfigured && (
        <ol className="pass-grid">
          {status.tiers.map((tier) => (
            <li
              key={tier.level}
              ref={tier.level === focus ? here : undefined}
              className={tier.unlocked ? "reached" : ""}
            >
              <b className="num" aria-label={`레벨 ${tier.level}`}>
                {tier.level}
              </b>
              <PassReward
                tier={tier}
                track="free"
                open={tier.unlocked}
                ready={ready}
                onClaim={() => onClaimReward(tier.level, "free")}
              />
            </li>
          ))}
        </ol>
      )}
      {isFirebaseConfigured && (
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
  if (!reward) return <span />;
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
