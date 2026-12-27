import { useMemo } from "react";
import { buildCharacterDex, characterName, type CharacterDexEntry } from "@shared/characters";
import type { ClothId } from "@shared/dolls";
import { checkinStatus, pickDailyMission } from "@shared/missions";
import type { CharacterId } from "@shared/player";
import type { ActionName, ActionResult, Actions } from "@shared/records";
import { currentSeason, passStatus, type SeasonPassTrack } from "@shared/season";
import type { ShopItem } from "@shared/shop";
import { track } from "@/lib/online";
import { ITEM_ART, passRewardKind, shopItemKind } from "./items";
import type { Prize } from "./Prize";
import { josa } from "./rules";
import { sfx } from "./sound";
import { UNSAVED, type PlayerStore } from "./usePlayer";

/** 출석·미션·상점·패스·도감에서 받을 수 있는 것과 누르는 일. */
export function useRewards({
  store,
  day,
  notify,
  onPrize,
}: {
  store: PlayerStore;
  /** 오늘 */
  day: string;
  notify: (text: string) => void;
  /** 받은 것을 크게 보여 준다 */
  onPrize: (prize: Prize) => void;
}) {
  const { player } = store;
  const status = useMemo(() => {
    if (!player) return null;
    const { profile, records } = player;
    return {
      checkin: checkinStatus(records.checkin, day),
      daily: {
        ...pickDailyMission(day, profile.bestScore),
        done: profile.completedDailyKeys.includes(day),
      },
      weekly: records.weekly,
      pass: passStatus(profile, records.pass, currentSeason(day)),
      dex: buildCharacterDex(profile),
    };
  }, [player, day]);

  /** 하고 나서 done이 돌려준 말로 알린다. 하지 못했으면 이유를 알린다. */
  const act = async <Name extends ActionName>(
    name: Name,
    input: Actions[Name],
    done: (result: ActionResult) => string,
  ) => {
    try {
      const result = await store.act(name, input);
      const text = result.done ? done(result) : result.message;
      notify(result.saved ? text : UNSAVED);
      return result.done;
    } catch (error) {
      notify((error as Error).message);
      return false;
    }
  };
  const celebrate = (art: Prize["art"], text: string) => {
    sfx.reward();
    onPrize({ art, text });
  };
  const gotStars = ({ reward }: ActionResult) => {
    const stars = reward?.stars ?? 0;
    celebrate("star", `+${stars}`);
    return `별 ${stars}개를 받았어요.`;
  };

  return {
    status,

    claimCheckin: async () => {
      const granted = await act("checkin", {}, gotStars);
      track("daily_claim", { granted });
    },
    claimWeekly: async (missionId: string) => {
      const granted = await act("weekly", { missionId }, gotStars);
      track("mission_claim", { missionId, granted });
    },
    claimPass: async (level: number, side: SeasonPassTrack) => {
      const granted = await act("pass", { level, track: side }, ({ reward }) => {
        const { character, stars, label = "보상" } = reward ?? {};
        celebrate(
          character ?? ITEM_ART[passRewardKind({ label, ...reward })],
          stars ? `+${stars}` : label,
        );
        return `${josa(label, "을", "를")} 받았어요.`;
      });
      track("pass_claim", { level, track: side, granted });
    },
    buy: async (item: ShopItem) => {
      const purchased = await act("buy", { itemId: item.id }, () => {
        celebrate(ITEM_ART[shopItemKind(item)], item.name);
        return `${josa(item.name, "을", "를")} 샀어요.`;
      });
      track("purchase", { productId: item.id, price: item.price, purchased });
    },
    rename: (nickname: string) => act("rename", { nickname }, () => "이름을 바꿨어요."),
    chooseMain: (animal: CharacterId) =>
      act("main", { animal }, () => {
        sfx.special();
        return `이제 ${josa(characterName(animal), "과", "와")} 함께해요.`;
      }),
    levelUp: ({ animal, name }: CharacterDexEntry) =>
      act("levelUp", { animal }, ({ player: { profile } }) => {
        const level = String(profile.characterLevels[animal]);
        celebrate(animal, `레벨 ${level}`);
        return `${josa(name, "이", "가")} 레벨 ${josa(level, "이", "가")} 됐어요.`;
      }),
    claimGathered: async (animal: CharacterId) => {
      const granted = await act("doll", { animal }, (result) => {
        if (result.reward?.stars) return gotStars(result);
        const name = characterName(animal);
        const cloth = result.reward?.cloth;
        celebrate(animal, cloth ? `${name} 천` : `${name} 목도리`);
        return cloth
          ? `${name} 천을 받아 판에 깔았어요.`
          : `${josa(name, "이", "가")} 목도리를 둘렀어요.`;
      });
      track("doll_claim", { animal, granted });
    },
    pickCloth: (cloth: ClothId) =>
      act("cloth", { cloth }, () => {
        sfx.land();
        return "";
      }),
    changeOutfit: (animal: CharacterId) =>
      act("outfit", { animal }, () => {
        sfx.land();
        return "";
      }),
  };
}

export type Rewards = ReturnType<typeof useRewards>;
export type RewardStatus = NonNullable<Rewards["status"]>;
