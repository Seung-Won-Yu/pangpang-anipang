import pileWide from "@/assets/machine/pile-wide.webp";
import pileWide1440 from "@/assets/machine/pile-wide-1440.webp";
import type { ShopItem } from "@/lib/liveOps";
import { MAX_HEARTS, type PlayerProfile } from "@/lib/player";
import { type ItemKind, Item, Stars, Layout, Group } from "./parts";
import { OWNED_PER_RUN, formatNumber, vipStatusLabel } from "../rules";

const OWNED_ITEMS = [
  ["hint", "힌트"],
  ["shuffle", "섞기"],
  ["timePlus", "3초 더"],
  ["hammer", "해머"],
] as const;

function shopItemKind(item: ShopItem): ItemKind {
  if (item.category === "hearts") return "heart";
  if (item.id.startsWith("shuffle")) return "shuffle";
  if (item.id.startsWith("time")) return "timePlus";
  if (item.id.startsWith("hammer")) return "hammer";
  if (item.category === "boosters") return "hint";
  if (item.id.startsWith("vip")) return "crown";
  if (item.id.startsWith("season")) return "ticket";
  return "gift";
}

export function ShopPanel({
  items,
  player,
  stars,
  hearts,
  onPurchaseItem,
  onClaimAdReward,
}: {
  items: ShopItem[];
  player: PlayerProfile | null;
  stars: number;
  hearts: number;
  onPurchaseItem: (item: ShopItem) => void;
  onClaimAdReward: () => void;
}) {
  const full = hearts >= MAX_HEARTS;
  const paid = items.filter((item) => item.currency === "iap");
  const inGame = items.filter((item) => item.currency !== "iap");
  const heartItems = inGame.filter((item) => item.category === "hearts");
  const helpItems = inGame.filter((item) => item.category !== "hearts");
  const vip = (player?.vipUntil ?? 0) > Date.now();

  const row = (item: ShopItem) => {
    const blocked = item.category === "hearts" && full;
    return (
      <li className="row shop-row" key={item.id}>
        <Item kind={shopItemKind(item)} />
        <div className="row-text">
          <strong>
            {item.name}
            {item.tag && <em>{item.tag}</em>}
          </strong>
          <small>
            {item.id.startsWith("vip") && vip ? vipStatusLabel(player?.vipUntil) : item.desc}
          </small>
        </div>
        <button
          type="button"
          className={
            item.currency !== "iap" && stars >= item.price ? "btn-small" : "btn-small soft"
          }
          onClick={() => onPurchaseItem(item)}
          disabled={!player || blocked}
          aria-label={`${item.name} 사기`}
        >
          {blocked ? (
            "가득"
          ) : item.currency === "stars" ? (
            <Stars value={item.price} />
          ) : (
            <span className="num">
              {item.currency === "iap" ? "₩" : "코인 "}
              {formatNumber(item.price)}
            </span>
          )}
        </button>
      </li>
    );
  };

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
      <Group title="가진 도움 아이템" note={`종류마다 한 판에 ${OWNED_PER_RUN}개까지`}>
        <ul className="shop-owned">
          {OWNED_ITEMS.map(([key, label]) => (
            <li key={key} className={player?.inventory[key] ? "" : "none"}>
              <Item kind={key} count={player?.inventory[key] ?? 0} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Group>

      <Group title="도움 아이템">
        <ul className="rows">{helpItems.map(row)}</ul>
      </Group>

      <Group title="하트" note={`${hearts} / ${MAX_HEARTS}`}>
        <ul className="rows">
          {heartItems.map(row)}
          <li className="row ad-reward-row">
            <Item kind="heart" />
            <div className="row-text">
              <strong>광고 보고 하트 받기</strong>
              <small>하트 1개를 채워요</small>
            </div>
            <button
              type="button"
              className="btn-small soft"
              onClick={onClaimAdReward}
              disabled={!player || full}
            >
              {full ? "가득" : "보기"}
            </button>
          </li>
        </ul>
      </Group>

      {paid.length > 0 && (
        <Group title="스토어 상품">
          <ul className="rows">{paid.map(row)}</ul>
        </Group>
      )}
    </Layout>
  );
}
