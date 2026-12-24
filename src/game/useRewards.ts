import { useCallback, useEffect, useState } from "react";
import { claimAdReward } from "@/lib/adRewards";
import {
  claimDailyCheckin,
  claimSeasonPassReward,
  claimWeeklyMission,
  getCharacterDex,
  getDailyCheckinStatus,
  getDailyMissionStatus,
  getSeasonPassStatus,
  getShopItems,
  getStageProgress,
  getWeeklyMissionStatus,
  levelUpCharacter,
  purchaseShopItem,
  setMainCharacter,
  type CharacterDexEntry,
  type DailyCheckinStatus,
  type DailyMissionStatus,
  type SeasonPassStatus,
  type SeasonPassTrack,
  type ShopItem,
  type StageProgress,
  type WeeklyMissionStatus,
} from "@/lib/liveOps";
import type { CharacterId, PlayerProfile } from "@/lib/player";
import { logTelemetryEvent } from "@/lib/telemetry";
import { ITEM_ART, passRewardKind, shopItemKind } from "./items";
import type { Prize } from "./Prize";
import { josa } from "./rules";
import { sfx } from "./sound";

interface Status {
  checkin: DailyCheckinStatus | null;
  daily: DailyMissionStatus | null;
  weekly: WeeklyMissionStatus | null;
  pass: SeasonPassStatus | null;
  stages: StageProgress | null;
  dex: CharacterDexEntry[];
}
const EMPTY: Status = {
  checkin: null,
  daily: null,
  weekly: null,
  pass: null,
  stages: null,
  dex: [],
};

/** 출석·미션·상점·패스·월드·도감의 상태와 할 일. 바뀐 프로필은 받은 함수로 게임에 알린다. */
export function useRewards({
  player,
  onProfile,
  notify,
  onPrize,
}: {
  player: PlayerProfile | null;
  onProfile: (profile: PlayerProfile) => void;
  notify: (text: string) => void;
  /** 받은 것을 크게 보여 준다 */
  onPrize: (prize: Prize) => void;
}) {
  const [shopItems, setShopItems] = useState<ShopItem[]>([]);
  const [status, setStatus] = useState(EMPTY);
  const patch = useCallback(
    (next: Partial<Status>) => setStatus((now) => ({ ...now, ...next })),
    [],
  );

  useEffect(() => {
    void getShopItems().then(setShopItems);
  }, []);

  useEffect(() => {
    if (!player) {
      setStatus(EMPTY);
      return;
    }
    let cancelled = false;
    void Promise.all([
      getDailyCheckinStatus(player),
      getDailyMissionStatus(player),
      getWeeklyMissionStatus(player),
      getSeasonPassStatus(player),
      getStageProgress(player),
      getCharacterDex(player),
    ]).then(([checkin, daily, weekly, pass, stages, dex]) => {
      if (!cancelled) setStatus({ checkin, daily, weekly, pass, stages, dex });
    });
    return () => {
      cancelled = true;
    };
  }, [player]);

  const celebrate = (art: Prize["art"], text: string) => {
    sfx.reward();
    onPrize({ art, text });
  };

  /** 프로필이 준비된 뒤에만 일을 하고, 실패하면 이유를 알린다. */
  const act = async (failed: string, run: (player: PlayerProfile) => Promise<void>) => {
    if (!player) {
      notify("계정 정보를 준비 중이에요.");
      return;
    }
    try {
      await run(player);
    } catch {
      notify(failed);
    }
  };

  const claimCheckin = () =>
    act("출석 저장에 실패했어요.", async (player) => {
      const result = await claimDailyCheckin(player);
      const { stars } = result.rewards;
      onProfile(result.profile);
      patch({ checkin: result.status });
      if (stars > 0) celebrate("star", `+${stars}`);
      notify(stars > 0 ? `별 ${stars}개를 받았어요.` : "오늘 출석 보상은 이미 받았어요.");
      void logTelemetryEvent("daily_claim", { granted: stars > 0, stars });
    });

  const claimWeekly = (missionId: string) =>
    act("주간 미션 저장에 실패했어요.", async (player) => {
      const result = await claimWeeklyMission(player, missionId);
      const { granted, rewards } = result;
      onProfile(result.profile);
      patch({ weekly: result.status });
      if (granted) celebrate("star", `+${rewards.stars}`);
      notify(granted ? `별 ${rewards.stars}개를 받았어요.` : result.message);
      void logTelemetryEvent("mission_claim", {
        missionId,
        period: "weekly",
        granted,
        stars: rewards.stars,
      });
    });

  const claimPass = (level: number, track: SeasonPassTrack) =>
    act("패스 보상 저장에 실패했어요.", async (player) => {
      const result = await claimSeasonPassReward(player, { level, track });
      const { granted, rewards } = result;
      onProfile(result.profile);
      patch({ pass: result.status });
      if (granted && rewards)
        celebrate(
          rewards.character ?? ITEM_ART[passRewardKind(rewards)],
          rewards.stars ? `+${rewards.stars}` : rewards.label,
        );
      notify(granted && rewards ? `${josa(rewards.label, "을", "를")} 받았어요.` : result.message);
      void logTelemetryEvent("pass_claim", { level, track, granted });
    });

  const buy = (item: ShopItem) =>
    act("상점 저장에 실패했어요.", async (player) => {
      const result = await purchaseShopItem(player, item);
      const { purchased } = result;
      onProfile(result.profile);
      if (purchased) celebrate(ITEM_ART[shopItemKind(item)], item.name);
      notify(purchased ? `${josa(item.name, "을", "를")} 샀어요.` : result.message);
      void logTelemetryEvent("purchase", {
        productId: item.productId ?? item.id,
        price: item.price,
        currency: item.currency,
        purchased,
      });
    });

  const watchAd = () =>
    act("광고 보상 지급에 실패했어요.", async (player) => {
      void logTelemetryEvent("ad_request", { rewardType: "heart" });
      void logTelemetryEvent("ad_view", { rewardType: "heart", completed: true });
      const result = await claimAdReward(player, "heart");
      onProfile(result.profile);
      if (result.rewards.hearts) celebrate("heart", `+${result.rewards.hearts}`);
      notify(
        (result.rewards.hearts ?? 0) > 0 ? "하트 1개를 받았어요." : "하트가 이미 가득 차 있어요.",
      );
      void logTelemetryEvent("ad_reward", {
        rewardType: "heart",
        granted: result.granted,
        alreadyGranted: result.alreadyGranted,
      });
    });

  const chooseMain = (animal: CharacterId) =>
    act("대표 동물을 바꾸지 못했어요.", async (player) => {
      onProfile(await setMainCharacter(player, animal));
      sfx.special();
      const name = status.dex.find((item) => item.animal === animal)?.name ?? "이 동물";
      notify(`이제 ${josa(name, "과", "와")} 함께해요.`);
    });

  const levelUp = (character: CharacterDexEntry) =>
    act("레벨을 올리지 못했어요.", async (player) => {
      const result = await levelUpCharacter(player, character.animal);
      onProfile(result.profile);
      if (result.leveled) celebrate(character.animal, `레벨 ${character.level + 1}`);
      notify(
        result.leveled
          ? `${josa(character.name, "이", "가")} 레벨 ${josa(String(character.level + 1), "이", "가")} 됐어요.`
          : `별 ${result.cost}개가 필요해요.`,
      );
    });

  return {
    ...status,
    shopItems,
    /** 판이 끝나 별을 새로 땄을 때 월드를 바로 맞춘다 */
    setStages: (stages: StageProgress) => patch({ stages }),
    claimCheckin,
    claimWeekly,
    claimPass,
    buy,
    watchAd,
    chooseMain,
    levelUp,
  };
}

export type Rewards = ReturnType<typeof useRewards>;
