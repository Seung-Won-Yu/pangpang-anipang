import type { SeasonPassReward } from "@/lib/liveOps/season";
import type { ShopItem } from "@/lib/liveOps/shop";
import type { ArtName } from "./ArtIcon";

/** 주고받는 것의 종류. 도움 아이템은 저장된 이름을 그대로 쓴다. */
export type ItemKind =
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

export const ITEM_ART: Record<ItemKind, ArtName> = {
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

export function shopItemKind(item: ShopItem): ItemKind {
  if (item.category === "hearts") return "heart";
  if (item.id.startsWith("shuffle")) return "shuffle";
  if (item.id.startsWith("time")) return "timePlus";
  if (item.id.startsWith("hammer")) return "hammer";
  if (item.category === "boosters") return "hint";
  if (item.id.startsWith("vip")) return "crown";
  if (item.id.startsWith("season")) return "ticket";
  return "gift";
}

export function passRewardKind(reward: SeasonPassReward): ItemKind {
  const booster = Object.keys(reward.inventory ?? {})[0] as ItemKind | undefined;
  return (
    booster ?? (reward.stars ? "star" : reward.coins ? "coin" : reward.hearts ? "heart" : "gift")
  );
}
