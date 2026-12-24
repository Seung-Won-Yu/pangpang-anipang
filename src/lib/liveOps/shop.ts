import { isOnline } from "../firebaseConfig";
import { MAX_HEARTS, type PlayerProfile, persistPlayerProfile } from "../player";
import {
  callLiveOpsFunction,
  getFirebaseLiveOpsApi,
  getLiveOpsConfigCached,
  markServerDown,
} from "./server";

type ShopCategory = "hearts" | "boosters" | "skins" | "pack";

export interface ShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  desc: string;
  price: number;
  currency: "stars" | "coins" | "iap";
  tag?: string;
  productId?: string;
}

interface ShopPurchaseResult {
  profile: PlayerProfile;
  purchased: boolean;
  message: string;
}

const fallbackShopItems: ShopItem[] = [
  {
    id: "heart-1",
    category: "hearts",
    name: "하트 1",
    desc: "바로 한 개 채워요",
    price: 50,
    currency: "stars",
  },
  {
    id: "heart-5",
    category: "hearts",
    name: "하트 5",
    desc: "다섯 개를 가득 채워요",
    price: 200,
    currency: "stars",
    tag: "인기",
  },
  {
    id: "hint-5",
    category: "boosters",
    name: "힌트 x5",
    desc: "맞출 곳을 알려 줘요",
    price: 60,
    currency: "stars",
  },
  {
    id: "shuffle-3",
    category: "boosters",
    name: "섞기 x3",
    desc: "판을 새로 섞어요",
    price: 90,
    currency: "stars",
  },
  {
    id: "time-2",
    category: "boosters",
    name: "3초 더 x2",
    desc: "남은 시간을 3초 늘려요",
    price: 120,
    currency: "stars",
  },
  {
    id: "hammer-2",
    category: "boosters",
    name: "해머 x2",
    desc: "고른 인형 하나를 뽑아요",
    price: 100,
    currency: "stars",
  },
  {
    id: "starter-pack",
    category: "pack",
    name: "신입 패키지",
    desc: "하트+부스터+스킨",
    price: 990,
    currency: "iap",
    tag: "70%",
    productId: "starter_pack",
  },
  {
    id: "season-pass",
    category: "pack",
    name: "시즌 패스",
    desc: "시즌 한정 보상",
    price: 9900,
    currency: "iap",
    tag: "HOT",
    productId: "season_pass_s2",
  },
  {
    id: "vip-monthly",
    category: "pack",
    name: "VIP 월정액",
    desc: "30일 VIP 혜택",
    price: 4900,
    currency: "iap",
    tag: "VIP",
    productId: "vip_monthly",
  },
];

/** 상품 이름표의 앞말이 뜻하는 도움 아이템 */
const BOOSTER_OF: Record<string, keyof PlayerProfile["inventory"]> = {
  hint: "hint",
  shuffle: "shuffle",
  time: "timePlus",
  hammer: "hammer",
};

export async function getShopItems(): Promise<ShopItem[]> {
  try {
    const config = await getLiveOpsConfigCached();
    if (Array.isArray(config?.shopItems) && config.shopItems.length) return config.shopItems;
    const api = await getFirebaseLiveOpsApi();
    if (!api) return fallbackShopItems;
    const { db, doc, getDoc } = api;
    const snapshot = await getDoc(doc(db, "liveConfig", "shopItems"));
    const items = snapshot.exists() ? snapshot.data().items : null;
    return Array.isArray(items) ? (items as ShopItem[]) : fallbackShopItems;
  } catch {
    markServerDown();
    return fallbackShopItems;
  }
}

export async function purchaseShopItem(
  profile: PlayerProfile,
  item: ShopItem,
): Promise<ShopPurchaseResult> {
  if (item.currency !== "stars") {
    return {
      profile,
      purchased: false,
      message: "스토어 결제 완료 후 영수증 검증으로 지급돼요.",
    };
  }

  if (isOnline(profile)) {
    const result = await callLiveOpsFunction<{ itemId: string }, ShopPurchaseResult>(
      "purchaseShopItem",
      { itemId: item.id },
    );
    if (result) return result;
  }

  if (profile.stars < item.price) {
    return {
      profile,
      purchased: false,
      message: `별 ${item.price}개가 필요해요.`,
    };
  }

  let nextProfile: PlayerProfile | null = null;

  if (item.category === "hearts") {
    const quantity = item.id.includes("5") ? 5 : 1;
    const hearts = Math.min(MAX_HEARTS, profile.hearts + quantity);
    if (hearts === profile.hearts) {
      return {
        profile,
        purchased: false,
        message: "하트가 이미 가득 찼어요.",
      };
    }
    nextProfile = {
      ...profile,
      hearts,
      stars: profile.stars - item.price,
      lastHeartAt: hearts >= MAX_HEARTS ? Date.now() : profile.lastHeartAt,
    };
  }

  if (item.category === "boosters") {
    const key = BOOSTER_OF[item.id.split("-")[0]] ?? "hint";
    const quantity = Number(item.id.match(/\d+/)?.[0] || 1);
    nextProfile = {
      ...profile,
      stars: profile.stars - item.price,
      inventory: {
        ...profile.inventory,
        [key]: (profile.inventory[key] || 0) + quantity,
      },
    };
  }

  if (!nextProfile) {
    return {
      profile,
      purchased: false,
      message: "아직 준비 중인 상품이에요.",
    };
  }

  await persistPlayerProfile(nextProfile);
  return {
    profile: nextProfile,
    purchased: true,
    message: `${item.name} 구매 완료`,
  };
}
