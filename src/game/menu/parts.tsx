import { type ReactNode, useEffect, useRef, useState } from "react";
import { Art } from "../ArtIcon";
import { capsuleImg } from "../art";
import type { Animal } from "../engine";
import { ITEM_ART, type ItemKind } from "../items";
import { formatNumber } from "../rules";
import { doll } from "../wardrobe";

/** 아이템 그림. 가진 수가 있으면 귀퉁이에 붙는다. */
export function Item({ kind, count }: { kind: ItemKind; count?: number }) {
  return (
    <span className="item" aria-hidden={count === undefined}>
      <Art name={ITEM_ART[kind]} size={48} />
      {count !== undefined && <em className="num">{count}</em>}
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="price num" aria-label={`별 ${formatNumber(value)}개`}>
      <Art name="star" size={22} />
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
      <img key={animal} src={doll(calm ? "body" : "joy", animal)} alt="" draggable={false} />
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
      <div className="meta-sheet">{children}</div>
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
      aria-valuenow={Math.min(100, Math.round(value * 100))}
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
