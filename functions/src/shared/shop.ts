import { applyReward, MAX_HEARTS, type PlayerProfile, type Reward } from "./player.js";

export interface ShopItem {
  id: string;
  category: "hearts" | "boosters" | "pack";
  name: string;
  desc: string;
  price: number;
  currency: "stars" | "iap";
  tag?: string;
  /** 사면 받는 것 */
  gives: Reward;
  /** 앱 마켓에 등록한 상품 이름 */
  productId?: string;
  /** VIP를 늘려 주는 날 수 */
  vipDays?: number;
  /** 이번 시즌 프리미엄 패스를 여는지 */
  premiumPass?: boolean;
}

export const SHOP: readonly ShopItem[] = [
  {
    id: "heart-1",
    category: "hearts",
    name: "하트 1",
    desc: "바로 한 개 채워요",
    price: 50,
    currency: "stars",
    gives: { hearts: 1 },
  },
  {
    id: "heart-5",
    category: "hearts",
    name: "하트 5",
    desc: "다섯 개를 가득 채워요",
    price: 200,
    currency: "stars",
    tag: "인기",
    gives: { hearts: 5 },
  },
  {
    id: "hint-5",
    category: "boosters",
    name: "힌트 x5",
    desc: "맞출 곳을 알려 줘요",
    price: 60,
    currency: "stars",
    gives: { inventory: { hint: 5 } },
  },
  {
    id: "shuffle-3",
    category: "boosters",
    name: "섞기 x3",
    desc: "판을 새로 섞어요",
    price: 90,
    currency: "stars",
    gives: { inventory: { shuffle: 3 } },
  },
  {
    id: "time-2",
    category: "boosters",
    name: "3초 더 x2",
    desc: "남은 시간을 3초 늘려요",
    price: 120,
    currency: "stars",
    gives: { inventory: { timePlus: 2 } },
  },
  {
    id: "hammer-2",
    category: "boosters",
    name: "해머 x2",
    desc: "고른 인형 하나를 뽑아요",
    price: 100,
    currency: "stars",
    gives: { inventory: { hammer: 2 } },
  },
  {
    id: "starter-pack",
    category: "pack",
    name: "신입 패키지",
    desc: "하트와 별, 도움 아이템",
    price: 990,
    currency: "iap",
    productId: "starter_pack",
    gives: {
      hearts: 5,
      stars: 300,
      inventory: { hint: 5, hammer: 1, shuffle: 3, timePlus: 2 },
    },
  },
  {
    id: "season-pass",
    category: "pack",
    name: "시즌 패스",
    desc: "이번 시즌 프리미엄 보상",
    price: 9900,
    currency: "iap",
    productId: "season_pass_s2",
    gives: { stars: 100 },
    premiumPass: true,
  },
  {
    id: "vip-monthly",
    category: "pack",
    name: "VIP 월정액",
    desc: "30일 VIP 혜택",
    price: 4900,
    currency: "iap",
    productId: "vip_monthly",
    gives: { hearts: 5, stars: 300 },
    vipDays: 30,
  },
];

/** 별로 산다. 사지 못하면 이유를 돌려준다. */
export function buyWithStars(profile: PlayerProfile, itemId: string) {
  const item = SHOP.find(({ id }) => id === itemId);
  const no = (message: string) => ({ profile, bought: false, message });
  if (!item) return no("아직 준비 중인 상품이에요.");
  if (item.currency !== "stars") return no("앱 마켓에서 결제하면 받을 수 있어요.");
  if (item.gives.hearts && profile.hearts >= MAX_HEARTS) return no("하트가 이미 가득 찼어요.");
  if (profile.stars < item.price) return no(`별 ${item.price}개가 필요해요.`);
  const paid = { ...profile, stars: profile.stars - item.price };
  return { profile: applyReward(paid, item.gives), bought: true, message: "" };
}

/** 앱 마켓 결제를 확인한 뒤 상품을 넣어 준다. 서버에서만 부른다. */
export function grantProduct(profile: PlayerProfile, item: ShopItem, now: number): PlayerProfile {
  const next = applyReward(profile, item.gives);
  return {
    ...next,
    seasonPassPremium: next.seasonPassPremium || item.premiumPass === true,
    vipUntil: item.vipDays
      ? Math.max(now, next.vipUntil) + item.vipDays * 86_400_000
      : next.vipUntil,
  };
}
