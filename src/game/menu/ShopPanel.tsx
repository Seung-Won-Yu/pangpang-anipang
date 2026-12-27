import { useState } from "react";
import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import { MAX_HEARTS, type PlayerProfile } from "@shared/player";
import { SHOP, type ShopItem } from "@shared/shop";
import { isOnline } from "@/lib/firebaseConfig";
import { useHeartWait } from "../clock";
import { shopItemKind } from "../items";
import { OWNED_PER_RUN, formatNumber, vipStatusLabel } from "../rules";
import { Group, Item, Layout, Stars } from "./parts";

const inGame = SHOP.filter((item) => item.currency === "stars");
const heartItems = inGame.filter((item) => item.category === "hearts");
const helpItems = inGame.filter((item) => item.category !== "hearts");
/** 앱 마켓에서 돈을 내고 사는 상품 */
const paidItems = SHOP.filter((item) => item.currency === "iap");

const OWNED_ITEMS = [
  ["hint", "힌트"],
  ["shuffle", "섞기"],
  ["timePlus", "3초 더"],
  ["hammer", "해머"],
] as const;

export function ShopPanel({
  profile,
  hearts,
  onPurchase,
}: {
  profile: PlayerProfile;
  hearts: number;
  onPurchase: (item: ShopItem) => void;
}) {
  const full = hearts >= MAX_HEARTS;
  // 하트가 모자라 들어왔으면 하트를 맨 위에 둔다. 사는 동안 자리가 바뀌지 않게 들어올 때 한 번만 정한다
  const [heartsFirst] = useState(!full);
  const vip = profile.vipUntil > Date.now();

  const row = (item: ShopItem) => {
    const blocked = item.category === "hearts" && full;
    return (
      <li className="row" key={item.id}>
        <Item kind={shopItemKind(item)} />
        <div className="row-text">
          <strong>
            {item.name}
            {item.tag && <em>{item.tag}</em>}
          </strong>
          <small>{item.vipDays && vip ? vipStatusLabel(profile.vipUntil) : item.desc}</small>
        </div>
        <button
          type="button"
          className={
            item.currency === "stars" && profile.stars >= item.price
              ? "btn-small"
              : "btn-small soft"
          }
          onClick={() => onPurchase(item)}
          disabled={blocked}
          aria-label={`${item.name} 사기`}
        >
          {blocked ? (
            "가득"
          ) : item.currency === "stars" ? (
            <Stars value={item.price} />
          ) : (
            <span className="num">₩{formatNumber(item.price)}</span>
          )}
        </button>
      </li>
    );
  };

  const heartGroup = (
    <Group title="하트" note={<HeartNote profile={profile} hearts={hearts} />}>
      <ul className="rows">{heartItems.map(row)}</ul>
    </Group>
  );

  return (
    <Layout
      stage={
        <div className="shop-window">
          <img
            src={pileWide1440}
            srcSet={`${pileWide1440} 1440w, ${pileWide} 2200w`}
            sizes="(min-width: 640px) 70vw, 100vw"
            alt=""
            draggable={false}
          />
          <strong className="pose-title">어서 와요</strong>
        </div>
      }
    >
      {heartsFirst && heartGroup}

      <Group title="가진 도움 아이템" note={`종류마다 한 판에 ${OWNED_PER_RUN}개까지`}>
        <ul className="shop-owned">
          {OWNED_ITEMS.map(([key, label]) => (
            <li key={key} className={profile.inventory[key] ? "" : "none"}>
              <Item kind={key} count={profile.inventory[key]} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Group>

      <Group title="도움 아이템">
        <ul className="rows">{helpItems.map(row)}</ul>
      </Group>

      {!heartsFirst && heartGroup}

      {isOnline(profile) && (
        <Group title="스토어 상품">
          <ul className="rows">{paidItems.map(row)}</ul>
        </Group>
      )}
    </Layout>
  );
}

function HeartNote({ profile, hearts }: { profile: PlayerProfile; hearts: number }) {
  const wait = useHeartWait(profile);
  return wait ? `${hearts}개, ${wait} 뒤 하나 더` : "월드와 대전에 하나씩 써요";
}
