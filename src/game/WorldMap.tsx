import type { CSSProperties } from "react";
import type { StageProgress } from "@/lib/liveOps";
import { bodyImg, tileImg } from "./art";
import type { Animal } from "./engine";
import { STAGE_COUNT } from "./goals";
import { Icon } from "./icons";

const LAST = STAGE_COUNT - 1;

/**
 * 길 위의 한 지점(단위 %). u는 0(발밑)에서 11(지평선)까지이고, 멀수록 작고 촘촘해진다.
 * 길·발판·동물이 모두 이 함수로 자리를 잡아서 원근이 서로 맞는다.
 */
function road(u: number) {
  const near = 1 - (0.48 * u) / LAST;
  const far = u - (0.24 * u * u) / LAST;
  // 사인 곡선의 꼭대기를 눌러 굽이를 둥글게 만든다
  const sway = Math.tanh(1.5 * Math.sin((u * Math.PI) / 2.7 + 0.35)) / Math.tanh(1.5);
  return { x: 50 + 31 * near * sway, y: 90 - (75 * far) / (0.76 * LAST), near };
}

/** 길의 면. 지나는 방향에 수직으로 폭을 주어 굽은 길로 만든다. */
function ribbon(from: number, to: number, width: number, drop = 0) {
  const left: string[] = [];
  const right: string[] = [];
  for (let u = from; u <= to + 0.001; u += 0.08) {
    const a = road(u - 0.02);
    const b = road(u + 0.02);
    const { x, y, near } = road(u);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = (-(b.y - a.y) / length) * width * near;
    const ny = ((b.x - a.x) / length) * width * near * 0.8;
    left.push(`${(x + nx).toFixed(2)} ${(y + ny + drop * near).toFixed(2)}`);
    right.unshift(`${(x - nx).toFixed(2)} ${(y - ny + drop * near).toFixed(2)}`);
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
}

const EDGE = ribbon(-1.4, 11.5, 7.4, 1.4);
const FACE = ribbon(-1.4, 11.5, 7.4);

/** 길이 비켜 간 자리에 서 있는 친구들 */
const friends: { animal: Animal; u: number; x: number }[] = [
  { animal: "cat", u: 0.8, x: 21 },
  { animal: "rabbit", u: 3.5, x: 82 },
  { animal: "chick", u: 6.1, x: 27 },
  { animal: "puppy", u: 8.7, x: 75 },
];

const place = (u: number, x?: number) => {
  const spot = road(u);
  return { left: `${x ?? spot.x}%`, top: `${spot.y}%`, "--near": spot.near } as CSSProperties;
};

/** 스테이지가 놓인 길. 열린 발판을 누르면 대표 동물이 그리로 간다. */
export function WorldMap({
  progress,
  animal,
  selected,
  onSelect,
}: {
  progress: StageProgress | null;
  animal: Animal;
  selected: number;
  onSelect: (stage: number) => void;
}) {
  const reached = progress?.currentStage ?? 1;
  return (
    <div className="world-map">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="road-face" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ffe9bd" />
            <stop offset="1" stopColor="#fff8e4" />
          </linearGradient>
        </defs>
        <path d={EDGE} fill="#d9a55c" />
        <path d={FACE} fill="url(#road-face)" />
      </svg>
      {friends
        .filter((item) => item.animal !== animal)
        .map((item) => (
          <img
            key={item.animal}
            className="world-friend"
            src={bodyImg[item.animal]}
            style={place(item.u, item.x)}
            alt=""
            draggable={false}
          />
        ))}
      <ol>
        {Array.from({ length: STAGE_COUNT }, (_, index) => {
          const stage = index + 1;
          const stars = progress?.stars[String(stage)] ?? 0;
          const open = stage <= reached;
          const state = stage === selected ? "now" : stars > 0 ? "done" : open ? "open" : "";
          return (
            <li key={stage}>
              <button
                type="button"
                className={`stop ${state}`}
                style={place(index)}
                disabled={!open}
                aria-current={stage === selected ? "step" : undefined}
                aria-label={`스테이지 ${stage}, ${open ? `별 ${stars}개` : "잠김"}`}
                onClick={() => onSelect(stage)}
              >
                <b className="num">{stage}</b>
                {stars > 0 && (
                  <span aria-hidden="true">
                    {[1, 2, 3].map((n) => (
                      <i key={n} className={n <= stars ? "on" : ""}>
                        <Icon name="star" size={14} />
                      </i>
                    ))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <span className="world-me" style={place(selected - 1)} aria-hidden="true">
        <img {...tileImg[animal]} sizes="80px" alt="" draggable={false} />
      </span>
    </div>
  );
}
