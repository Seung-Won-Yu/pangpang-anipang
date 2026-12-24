import { memo } from "react";
import { COLS } from "./engine";
import { GAME_SECONDS } from "./rules";

/** 테두리 폭(칸 단위). 그림을 만드는 tools/render_toys.py의 EDGE와 같아야 전구가 겹친다. */
const EDGE = 0.3;
const HALF = COLS / 2;
const OUTER = HALF + EDGE;

/** 전구 하나의 자리. 맨 위 가운데에서 시계 방향으로 돈다. */
function bulbAt(k: number): [number, number] {
  const middle = HALF + EDGE * 0.52;
  const side = 2 * middle;
  const way = (((k + 0.5) * 4 * side) / GAME_SECONDS + side / 2) % (4 * side);
  const t = (way % side) - middle;
  let [x, y] = [
    [t, middle],
    [middle, -t],
    [-t, -middle],
    [-middle, t],
  ][Math.floor(way / side)];
  const corner = middle - 0.3;
  if (Math.abs(x) > corner && Math.abs(y) > corner) {
    const dx = Math.abs(x) - corner;
    const dy = Math.abs(y) - corner;
    const pull = Math.max(dx, dy) / Math.hypot(dx, dy);
    x = Math.sign(x) * (corner + dx * pull);
    y = Math.sign(y) * (corner + dy * pull);
  }
  return [x, -y];
}

const BULBS = Array.from({ length: GAME_SECONDS }, (_, k) => bulbAt(k));

/** 보드를 두른 전구 60개가 곧 60초다. 1초에 하나씩, 맨 위에서 시계 방향으로 꺼진다. */
export const Bulbs = memo(function Bulbs({ lit, className }: { lit: number; className: string }) {
  return (
    <svg
      className={`bulbs ${className}`}
      viewBox={`${-OUTER} ${-OUTER} ${OUTER * 2} ${OUTER * 2}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="bulb-glow">
          <stop offset="0.25" stopColor="#ffc648" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ffb52a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="bulb-hot">
          <stop offset="0.25" stopColor="#ff4b2e" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ff2d1a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="bulb-core" cx="0.42" cy="0.36">
          <stop offset="0" stopColor="#fffbe2" />
          <stop offset="0.5" stopColor="#ffe07a" />
          <stop offset="1" stopColor="#ffb936" />
        </radialGradient>
      </defs>
      {BULBS.map(([x, y], k) => (
        <g
          key={k}
          className={`bulb g${k % 3} ${k >= GAME_SECONDS - lit ? "on" : ""}`}
          style={{ transitionDelay: className.includes("wake") ? `${k * 18}ms` : undefined }}
        >
          <circle className="glow" cx={x} cy={y} r="0.25" />
          <circle cx={x} cy={y} r="0.093" fill="url(#bulb-core)" />
        </g>
      ))}
    </svg>
  );
});
