import { type ReactNode, useEffect, useRef, useState } from "react";
import { bodyImg, capsuleImg, joyImg } from "../art";
import type { Animal } from "../engine";
import { Icon, type IconName } from "../icons";
import { formatNumber } from "../rules";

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
const ITEM_ICON: Record<ItemKind, IconName> = {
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

/** 게임 조작판과 같은 누름 단추 모양의 아이템 그림. */
export function Item({ kind, count }: { kind: ItemKind; count?: number }) {
  return (
    <span className={`item ${kind}`} aria-hidden={count === undefined}>
      <Icon name={ITEM_ICON[kind]} />
      {count !== undefined && <em className="num">{count}</em>}
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="price num" aria-label={`별 ${formatNumber(value)}개`}>
      <Icon name="star" size={18} />
      {formatNumber(value)}
    </span>
  );
}

/** 턱 위에 서 있는 동물과 그 화면의 한마디. */
export function Pose({
  animal,
  title,
  note,
  calm,
  prize,
}: {
  animal: Animal;
  title: string;
  note?: string;
  calm?: boolean;
  /** 옆에 놓인 캡슐 속 동물 */
  prize?: Animal;
}) {
  return (
    <div className={`pose ${prize ? "with-prize" : ""}`}>
      <img key={animal} src={(calm ? bodyImg : joyImg)[animal]} alt="" draggable={false} />
      {prize && (
        <img
          className="pose-prize"
          src={capsuleImg[prize]}
          alt=""
          loading="lazy"
          draggable={false}
        />
      )}
      <div>
        <strong className={`pose-title num ${title.length > 6 ? "long" : ""}`}>{title}</strong>
        {note && <p className="num">{note}</p>}
      </div>
    </div>
  );
}

export function Layout({ stage, children }: { stage: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="meta-stage">{stage}</div>
      <div className="meta-sheet shelf">{children}</div>
    </>
  );
}

export function Group({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="group">
      <div className="group-head">
        <h2>{title}</h2>
        {note && <span className="num">{note}</span>}
      </div>
      {children}
    </section>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong className="num">{value}</strong>
    </div>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="bar level"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value * 100)}
    >
      <i style={{ transform: `scaleX(${Math.min(1, value)})` }} />
    </div>
  );
}

export interface Notice {
  id: number;
  text: string;
}

/** 방금 한 일의 결과. 스크롤 위치와 상관없이 늘 같은 자리에 잠깐 뜬다. */
export function Toast({ notice }: { notice: Notice }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    if (!notice.text) return;
    ref.current?.animate({ scale: ["0.94", "1"] }, { duration: 180, easing: "ease-out" });
    const timer = window.setTimeout(() => setSeen(notice.id), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <p
      ref={ref}
      className="meta-toast"
      role="status"
      data-on={Boolean(notice.text) && seen !== notice.id}
    >
      {notice.text}
    </p>
  );
}
