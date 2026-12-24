import type {
  SeasonPassReward,
  SeasonPassStatus,
  SeasonPassTier,
  SeasonPassTrack,
} from "@/lib/liveOps";
import { tileImg } from "../art";
import type { Animal } from "../engine";
import { Icon } from "../icons";
import { type ItemKind, Item, Pose, Layout, Group, Meter } from "./parts";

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
