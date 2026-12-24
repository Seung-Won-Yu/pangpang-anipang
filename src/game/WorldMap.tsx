import type { CSSProperties } from "react";
import type { StageProgress } from "@/lib/liveOps/stages";
import type { Animal } from "./engine";
import { STAGE_COUNT } from "./goals";
import { Icon } from "./icons";
import { doll } from "./wardrobe";

/** 사방치기 판의 칸. 앞에서부터 한 칸과 두 칸이 번갈아 나온다. 마지막 줄 너머가 하늘이다. */
const CELLS = Array.from({ length: STAGE_COUNT }, (_, i) => {
  const pair = i % 3;
  const row = Math.floor(i / 3) * 2 + (pair > 0 ? 1 : 0);
  return { row, x: pair === 0 ? 0 : pair === 1 ? -0.5 : 0.5 };
});
const ROWS = CELLS[STAGE_COUNT - 1].row + 1;

/** 멀리 있는 줄일수록 작고 촘촘하게 보인다. */
const near = (depth: number) => 1 / (1 + 0.045 * depth);
const NEAR_Y = 96;
const FAR_Y = 15;
const across = (x: number, depth: number) => 50 + x * 30 * near(depth);
const down = (depth: number) => NEAR_Y - ((NEAR_Y - FAR_Y) * (1 - near(depth))) / (1 - near(ROWS));

const corner = (x: number, depth: number) =>
  `${across(x, depth).toFixed(2)} ${down(depth).toFixed(2)}`;

/** 매트에 꿰매 붙인 조각 하나. 옆 조각과 바늘땀이 겹치지 않게 조금씩 띄운다. */
const SEAM = 0.12;
const outline = ({ row, x }: { row: number; x: number }) =>
  `M${corner(x - 0.5 + SEAM / 2, row + SEAM)}L${corner(x + 0.5 - SEAM / 2, row + SEAM)}L${corner(x + 0.5 - SEAM / 2, row + 1 - SEAM)}L${corner(x - 0.5 + SEAM / 2, row + 1 - SEAM)}Z`;

const SKY = `M${corner(-1, ROWS)}C${across(-1, ROWS)} 1 ${across(1, ROWS)} 1 ${corner(1, ROWS)}Z`;

const place = (x: number, depth: number) =>
  ({
    left: `${across(x, depth)}%`,
    top: `${down(depth)}%`,
    "--near": near(depth),
  }) as CSSProperties;

/** 옆에서 차례를 기다리는 친구들 */
const friends: { animal: Animal; x: number; depth: number }[] = [
  { animal: "cat", x: -1.32, depth: 0.3 },
  { animal: "rabbit", x: 1.36, depth: 2.4 },
  { animal: "chick", x: -1.4, depth: 4.4 },
  { animal: "panda", x: 1.42, depth: 6.4 },
];

/** 펠트 매트에 수놓은 사방치기 판. 열린 칸을 누르면 대표 동물이 그 칸으로 간다. */
export function WorldMap({
  progress,
  animal,
  selected,
  onSelect,
  onLocked,
}: {
  progress: StageProgress | null;
  animal: Animal;
  selected: number;
  onSelect: (stage: number) => void;
  /** 아직 닫힌 칸을 눌렀을 때 */
  onLocked: () => void;
}) {
  const reached = progress?.currentStage ?? 1;
  const stages = CELLS.map((cell, index) => {
    const stage = index + 1;
    const stars = progress?.stars[String(stage)] ?? 0;
    const open = stage <= reached;
    const state = stage === selected ? "now" : stars > 0 ? "done" : open ? "open" : "locked";
    return { ...cell, stage, stars, open, state };
  });
  const here = CELLS[selected - 1];

  return (
    <div className="world-map">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {stages.map((cell) => (
          <path key={cell.stage} className={cell.state} d={outline(cell)} />
        ))}
        <path d={SKY} />
      </svg>
      <span className="world-sky" style={place(0, ROWS)} aria-hidden="true">
        하늘
      </span>
      {friends
        .filter((item) => item.animal !== animal)
        .map((item) => (
          <img
            key={item.animal}
            className="world-friend"
            src={doll("body", item.animal)}
            style={place(item.x, item.depth)}
            alt=""
            draggable={false}
          />
        ))}
      <ol>
        {stages.map(({ stage, stars, open, state, row, x }) => (
          <li key={stage}>
            <button
              type="button"
              className={`stop ${state}`}
              style={{
                ...place(x, row + 0.5),
                width: `${30 * near(row + 0.5)}%`,
                height: `${down(row) - down(row + 1)}%`,
              }}
              aria-disabled={!open}
              aria-current={stage === selected ? "step" : undefined}
              aria-label={`스테이지 ${stage}, ${open ? `별 ${stars}개` : "잠김"}`}
              onClick={() => (open ? onSelect(stage) : onLocked())}
            >
              <b className="num">{stage}</b>
              {!open && <Icon name="lock" size={16} />}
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
        ))}
      </ol>
      <span className="world-me" style={place(here.x, here.row + 0.3)} aria-hidden="true">
        <img src={doll("joy", animal)} alt="" draggable={false} />
      </span>
    </div>
  );
}
