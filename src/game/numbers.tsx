import { useEffect, useRef } from "react";
import { formatNumber } from "./rules";

/** 목표 값까지 짧게 굴러 올라가는 숫자. */
export function RollingNumber({
  value,
  ms = 240,
  from = 0,
}: {
  value: number;
  ms?: number;
  from?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from);
  useEffect(() => {
    const from = shown.current;
    if (from === value) {
      ref.current!.textContent = formatNumber(value);
      return;
    }
    const begin = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - begin) / ms));
      shown.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      if (ref.current) ref.current.textContent = formatNumber(shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <span ref={ref} />;
}

/** 이름과 값 한 칸 */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong className="num">{value}</strong>
    </div>
  );
}
