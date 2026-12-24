import { type MouseEvent, type PointerEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import { Icon } from "./icons";

const isWide = () => window.matchMedia("(min-width: 900px)").matches;
const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const CURVE = "cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * 화면 위에 뜨는 창. 휴대폰에서는 아래에서 올라오고 머리 부분을 끌어내려 닫을 수 있다.
 * 바깥을 누르거나 Esc를 눌러도 닫히고, 닫으면 창을 열었던 단추로 초점이 돌아간다.
 */
export function Sheet({
  title,
  note,
  className,
  closeText,
  onClose,
  children,
}: {
  title: string;
  note: string;
  className: string;
  /** 있으면 X 대신 이 글자로 닫는 단추를 만든다 */
  closeText?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const leaving = useRef(false);
  const drag = useRef<{ startY: number; y: number; at: number; speed: number } | null>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.focus();
    return () => dialog.close();
  }, []);

  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    const dialog = ref.current!;
    dialog.dataset.leaving = "";
    dialog.animate(
      isWide()
        ? { opacity: 0, transform: "scale(0.97)" }
        : { transform: `translateY(${dialog.offsetHeight + 24}px)` },
      { duration: isStill() ? 0 : 200, easing: CURVE, fill: "forwards" },
    ).onfinish = onClose;
  };

  const outside = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return;
    const box = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) leave();
  };

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (drag.current || isWide() || (event.target as Element).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      startY: event.clientY,
      y: event.clientY,
      at: event.timeStamp,
      speed: 0,
    };
  };
  const pull = (event: PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held) return;
    const span = event.timeStamp - held.at;
    if (span > 0) held.speed = (event.clientY - held.y) / span;
    held.y = event.clientY;
    held.at = event.timeStamp;
    const offset = held.y - held.startY;
    // 위로는 버티는 느낌만 준다
    ref.current!.style.transform = `translateY(${offset > 0 ? offset : offset / 8}px)`;
  };
  const release = (event: PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held) return;
    drag.current = null;
    const offset = held.y - held.startY;
    // 끌다가 멈춘 뒤 놓은 것은 던진 것이 아니다
    const flung = event.timeStamp - held.at < 80 && held.speed > 0.5;
    if (offset > 120 || (offset > 16 && flung)) {
      leave();
      return;
    }
    const dialog = ref.current!;
    const from = dialog.style.transform;
    dialog.style.transform = "";
    if (from) dialog.animate({ transform: [from, "none"] }, { duration: 260, easing: CURVE });
  };

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`}
      aria-label={title}
      tabIndex={-1}
      onClick={outside}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <header
        className="sheet-head"
        onPointerDown={grab}
        onPointerMove={pull}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <h2>{title}</h2>
        <span className="num">{note}</span>
        {closeText ? (
          <button type="button" className="sheet-skip" onClick={leave}>
            {closeText}
          </button>
        ) : (
          <button
            type="button"
            className="sheet-close"
            onClick={leave}
            aria-label={`${title} 닫기`}
          >
            <Icon name="close" />
          </button>
        )}
      </header>
      {children}
    </dialog>
  );
}
