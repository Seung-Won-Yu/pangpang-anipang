import { useCallback, useEffect, useRef } from "react";
import { Art, type ArtName } from "./ArtIcon";
import { ANIMALS, type Animal } from "./engine";
import { doll } from "./wardrobe";
import "./prize.css";

export interface Prize {
  /** 받은 것의 그림. 동물이면 신난 인형이 나온다. */
  art: ArtName | Animal;
  text: string;
}

const FLYING = 7;

/** 뜨자마자 눌린 것은 앞 화면을 누르려던 손가락이다 */
const DEAF_MS = 250;

/** 받은 것을 화면 한가운데에 크게 보여 준다. 별이면 가진 별 자리로 날아간다. 아무 데나 누르면 바로 닫힌다. */
export function PrizePop({ prize, onDone }: { prize: Prize; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { art, text } = prize;
  const born = useRef(0);
  const close = useCallback(() => {
    const veil = box.current;
    if (!veil || performance.now() - born.current < DEAF_MS) return;
    veil.animate(
      { opacity: [getComputedStyle(veil).opacity, "0"] },
      { duration: 140, fill: "forwards" },
    ).onfinish = onDone;
  }, [onDone]);
  const animal = (ANIMALS as readonly string[]).includes(art) ? (art as Animal) : null;

  // 뒤에 가려진 단추가 키보드로 눌리지 않게 한다
  useEffect(() => {
    born.current = performance.now();
    const key = (event: KeyboardEvent) => {
      if (!["Enter", " ", "Escape"].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [close]);

  useEffect(() => {
    const timer = window.setTimeout(onDone, 1700);
    const purse = document.querySelector<HTMLElement>("[data-purse]");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (art !== "star" || !purse || calm) return () => window.clearTimeout(timer);
    const to = purse.getBoundingClientRect();
    const flying = [...box.current!.querySelectorAll<HTMLElement>(".prize-fly")];
    const moves = flying.map((node, i) => {
      const from = node.getBoundingClientRect();
      const x = to.left + 22 - from.left - from.width / 2;
      const y = to.top + to.height / 2 - from.top - from.height / 2;
      const turn = (i / FLYING) * Math.PI * 2;
      const out = `translate(${Math.cos(turn) * 84}px, ${Math.sin(turn) * 84}px)`;
      return node.animate(
        [
          { transform: "scale(0.4)", opacity: 0 },
          { transform: out, opacity: 1, offset: 0.35, easing: "cubic-bezier(0.6, 0, 0.7, 0.4)" },
          { transform: `translate(${x}px, ${y}px) scale(0.6)`, opacity: 1 },
        ],
        { duration: 760, delay: 420 + i * 50, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
      );
    });
    const bump = purse.animate(
      { scale: ["1", "1.16", "1"] },
      { duration: 300, delay: 1180, iterations: 1, easing: "ease-out" },
    );
    return () => {
      window.clearTimeout(timer);
      for (const move of [...moves, bump]) move.cancel();
    };
  }, [art, onDone]);

  return (
    <div ref={box} className="prize" aria-hidden="true" onClick={close}>
      <i className="prize-rays" />
      <div className="prize-body">
        {animal ? (
          <img src={doll("joy", animal)} alt="" />
        ) : (
          <Art name={art as ArtName} size={120} />
        )}
        <strong className="num">{text}</strong>
      </div>
      {art === "star" &&
        Array.from({ length: FLYING }, (_, i) => (
          <span className="prize-fly" key={i}>
            <Art name="star" size={36} />
          </span>
        ))}
    </div>
  );
}
