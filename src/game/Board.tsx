import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import emptyClaw from "@/assets/claw/empty.webp";
import { TILE_SIZES, tileImg } from "./art";
import { Bulbs } from "./Bulbs";
import { Burst } from "./burst";
import { type Animal, COLS, ROWS } from "./engine";
import { FRAME, FRAME_SET, FRAME_SIZES } from "./frame";
import {
  type Rush,
  type RushFx,
  type Tile,
  CLEAR_MS,
  FALL_MS,
  FUSE_MS,
  SWAP_MS,
  SWEEP_MS,
} from "./rush";
import { isStill } from "./motion";
import { formatNumber } from "./rules";
import { vibrate } from "./prefs";
import { sfx } from "./sound";
import { SpecialMark } from "./SpecialMark";
import { useHud } from "./useHud";
import { doll, matImg, useLook } from "./wardrobe";

const SWAP_EASE = "cubic-bezier(0.25, 0.8, 0.35, 1)";
/** y = x² 를 그대로 옮긴 곡선. 엔진의 낙하식과 같아야 도중에 목적지가 바뀌어도 이어진다. */
const FALL_EASE = "cubic-bezier(0.3333, 0, 0.6667, 0.3333)";

const at = (c: number, r: number) => `translate(${c * 100}%, ${r * 100}%)`;
const ANIMAL_NAME = {
  puppy: "강아지",
  cat: "고양이",
  rabbit: "토끼",
  bear: "곰",
  panda: "판다",
  chick: "병아리",
};

interface Drag {
  id: number;
  x: number;
  y: number;
  node: HTMLElement;
  other: HTMLElement | null;
  dx: number;
  dy: number;
}

export function Board({ rush }: { rush: Rush }) {
  const tiles = useSyncExternalStore(rush.subscribeBoard, rush.getTiles);
  const hint = useHud(rush, (hud) => hud.hint);
  const fever = useHud(rush, (hud) => hud.fever);
  const aiming = useHud(rush, (hud) => hud.aiming);
  const mat = matImg(useLook().cloth);
  const [cursor, setCursor] = useState<{ r: number; c: number; held: boolean } | null>(null);

  const boardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clawsRef = useRef<HTMLDivElement>(null);
  const drags = useRef(new Map<number, Drag>());

  useEffect(() => {
    const board = boardRef.current!;
    const burst = new Burst(canvasRef.current!, board);
    const resize = new ResizeObserver(() => burst.fit());
    resize.observe(board);

    const shake = (size: number, ms: number) => {
      if (calm) return;
      board.animate(
        [0, 1, -0.8, 0.55, -0.3, 0].map((k, i) => ({
          transform: `translate(${k * size}px, ${(i % 2 ? -k : k) * size * 0.6}px)`,
        })),
        { duration: ms, easing: "ease-out" },
      );
    };

    const calm = isStill();
    /** 가운데를 0으로 본 세로줄의 좌우 위치. 소리가 나는 쪽을 정한다 */
    const side = (c: number) => (c / (COLS - 1)) * 1.2 - 0.6;

    /** 집게가 세로줄을 타고 바닥까지 내려왔다가 인형을 물고 올라간다. */
    const dropClaw = (c: number, delay: number, catches: Animal) => {
      sfx.claw(side(c), delay / 1000);
      if (calm) return;
      const arm = document.createElement("div");
      arm.className = "claw-arm";
      arm.style.left = `${((c + 0.5) / COLS) * 100}%`;
      const image = new Image();
      image.src = emptyClaw;
      image.alt = "";
      arm.append(image);
      clawsRef.current!.append(arm);
      const down = arm.animate(
        [{ transform: "translate(-50%, -100%)" }, { transform: "translate(-50%, 0)" }],
        { duration: SWEEP_MS * ROWS, delay, easing: "linear", fill: "both" },
      );
      down.onfinish = () => {
        image.src = doll("claw", catches);
        arm.animate(
          [{ transform: "translate(-50%, 0)" }, { transform: "translate(-50%, -104%)" }],
          { duration: 520, delay: 70, easing: "cubic-bezier(0.5, 0, 0.7, 0.6)", fill: "both" },
        ).onfinish = () => arm.remove();
      };
    };

    const play = (fx: RushFx) => {
      switch (fx.type) {
        case "swap":
          sfx.swap();
          break;
        case "miss":
          sfx.miss();
          vibrate(24);
          break;
        case "pop": {
          const power = fx.power + (fx.cells.length >= 8 ? 1 : 0);
          burst.pop(fx.cells, power > 0 || fx.fever);
          sfx.pop(Math.max(1, fx.combo), power, fx.cells[0].animal, side(fx.at[1]));
          for (const drop of fx.drops) {
            const floor = fx.cells.find((cell) => cell.c === drop.c && cell.r === ROWS - 1);
            dropClaw(drop.c, drop.delay, (floor ?? fx.cells[0]).animal);
          }
          if (fx.created !== "none") sfx.special();
          if (power > 0) shake(power >= 3 ? 7 : 4, 260);
          vibrate(power > 0 ? [14, 24, 32] : 10);
          const [r, c] = fx.at;
          const big = Math.min(1.45, 0.92 + fx.cells.length * 0.022 + fx.combo * 0.008);
          if (fx.gained > 0)
            burst.text(
              Math.max(r, 0.5),
              c,
              `+${formatNumber(fx.gained)}`,
              fx.fever ? "#ff9ccb" : "#ffd34d",
              big,
            );
          // 콤보 수는 막대에 늘 보이므로 판 위에서는 이정표만 알린다
          if (fx.combo >= 2 && (fx.combo < 5 || fx.combo % 5 === 0))
            burst.text(Math.max(r, 0.5) - 0.78, c, `${fx.combo}콤보`, "#ffffff", big * 0.72, 40);
          break;
        }
        case "fuse":
          // 하나로 뭉쳤다가 터진다
          for (const id of fx.ids)
            nodeOf(id)
              ?.querySelector(".tile-body")
              ?.animate(
                [
                  { transform: "none" },
                  { transform: "scale(0.7)", offset: 0.6 },
                  { transform: "scale(1.3)" },
                ],
                { duration: FUSE_MS, easing: "ease-in-out" },
              );
          vibrate([10, 90, 40]);
          break;
        case "land":
          window.setTimeout(sfx.land, FALL_MS * Math.sqrt(fx.rows));
          break;
        case "spawn":
          sfx.special();
          break;
        case "mission":
          sfx.special();
          break;
        case "fever":
          if (!fx.on) break;
          sfx.fever();
          vibrate([20, 35, 50]);
          shake(6, 420);
          break;
        case "lastpull":
          shake(8, 620);
          break;
      }
    };
    const off = rush.subscribeFx(play);
    return () => {
      off();
      resize.disconnect();
      burst.stop();
    };
  }, [rush]);

  const nodeOf = (id: number) =>
    boardRef.current?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;

  /** 손을 뗀 위치에서 제자리(또는 새 자리)로 이어서 움직인다. */
  const release = (drag: Drag) => {
    drags.current.forEach((item, key) => item === drag && drags.current.delete(key));
    for (const node of [drag.node, drag.other]) {
      if (!node) continue;
      const from = node.style.translate;
      node.classList.remove("held");
      node.style.translate = "";
      if (from && from !== "none")
        node.animate([{ translate: from }, { translate: "0px 0px" }], {
          duration: SWAP_MS,
          easing: SWAP_EASE,
        });
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button > 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const c = Math.floor(((event.clientX - box.left) / box.width) * COLS);
    const r = Math.floor(((event.clientY - box.top) / box.height) * ROWS);
    const tile = rush.tileAt(r, c);
    const node = tile && nodeOf(tile.id);
    if (!tile || !node || tile.state === "clear" || rush.hud.phase !== "play") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    node.classList.add("held");
    drags.current.set(event.pointerId, {
      id: tile.id,
      x: event.clientX,
      y: event.clientY,
      node,
      other: null,
      dx: 0,
      dy: 0,
    });
    if (cursor && !cursor.held) setCursor(null);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = drags.current.get(event.pointerId);
    if (!drag) return;
    const size = event.currentTarget.clientWidth / COLS;
    const mx = event.clientX - drag.x;
    const my = event.clientY - drag.y;
    const sideways = Math.abs(mx) > Math.abs(my);
    const raw = sideways ? mx : my;
    if (Math.abs(raw) < 3) return;
    const dx = sideways ? Math.sign(raw) : 0;
    const dy = sideways ? 0 : Math.sign(raw);

    if (dx !== drag.dx || dy !== drag.dy) {
      if (drag.other) drag.other.style.translate = "";
      drag.dx = dx;
      drag.dy = dy;
      const tile = rush.tiles.find((item) => item.id === drag.id);
      const next = tile && rush.tileAt(tile.r + dy, tile.c + dx);
      drag.other = next ? nodeOf(next.id) : null;
    }
    // 밀 곳이 없으면 조금만 따라간다
    const pull = drag.other ? Math.min(Math.abs(raw), size) : Math.min(Math.abs(raw) * 0.25, 8);
    drag.node.style.translate = `${dx * pull}px ${dy * pull}px`;
    if (drag.other) drag.other.style.translate = `${-dx * pull * 0.6}px ${-dy * pull * 0.6}px`;

    if (drag.other && Math.abs(raw) >= Math.max(11, size * 0.28)) {
      release(drag);
      setCursor(null);
      rush.move(drag.id, dy, dx);
    }
  };

  // 게임이 열리면 방향키가 바로 듣는다
  useEffect(() => boardRef.current!.focus({ preventScroll: true }), []);

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = drags.current.get(event.pointerId);
    if (!drag) return;
    release(drag);
    const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    if (event.type !== "pointerup" || moved >= 10) return;
    const tile = rush.tiles.find((item) => item.id === drag.id);
    if (rush.tap(drag.id) || !tile) return setCursor(null);
    // 밀기 어려운 사람은 하나를 고르고 그 옆을 눌러도 된다
    const picked = cursor?.held ? cursor : null;
    const dr = picked ? tile.r - picked.r : 0;
    const dc = picked ? tile.c - picked.c : 0;
    const first = picked && rush.tileAt(picked.r, picked.c);
    if (first && Math.abs(dr) + Math.abs(dc) === 1) {
      rush.move(first.id, dr, dc);
      setCursor(null);
    } else setCursor(picked && !dr && !dc ? null : { r: tile.r, c: tile.c, held: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }[event.key];
    const now = cursor ?? { r: 3, c: 3, held: false };
    if (step) {
      event.preventDefault();
      const r = Math.min(ROWS - 1, Math.max(0, now.r + step[0]));
      const c = Math.min(COLS - 1, Math.max(0, now.c + step[1]));
      const tile = rush.tileAt(now.r, now.c);
      if ((now.held || event.shiftKey) && cursor && tile) {
        rush.move(tile.id, step[0], step[1]);
        setCursor({ ...now, held: false });
      } else setCursor(cursor ? { r, c, held: false } : now);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      const tile = rush.tileAt(now.r, now.c);
      if (tile && rush.tap(tile.id)) setCursor({ ...now, held: false });
      else setCursor({ ...now, held: !now.held });
    }
  };

  return (
    <div className={`board-frame ${fever ? "fever" : ""} ${aiming ? "aiming" : ""}`}>
      <img
        className="board-art"
        src={mat ?? FRAME}
        srcSet={mat ? undefined : FRAME_SET}
        sizes={FRAME_SIZES}
        alt=""
        draggable={false}
      />
      <TimeBulbs rush={rush} fever={fever} />
      <div
        ref={boardRef}
        className="game-board"
        tabIndex={0}
        role="application"
        aria-label="인형 판. 방향키로 고르고 스페이스를 누른 뒤 방향키로 밀어요. 하나를 누르고 그 옆을 눌러도 돼요."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onBlur={() => setCursor(null)}
      >
        <div className="board-tiles">
          {tiles.map((tile) => {
            const from = hint && hint.from[0] === tile.r && hint.from[1] === tile.c;
            const to = hint && hint.to[0] === tile.r && hint.to[1] === tile.c;
            const nudge = from
              ? `${hint.to[1] - hint.from[1]} ${hint.to[0] - hint.from[0]}`
              : to
                ? `${hint.from[1] - hint.to[1]} ${hint.from[0] - hint.to[0]}`
                : "";
            return <TileView key={tile.id} tile={tile} rush={rush} nudge={nudge} />;
          })}
          {cursor && (
            <div
              className={`cursor ${cursor.held ? "held" : ""}`}
              style={{ transform: at(cursor.c, cursor.r) }}
            />
          )}
        </div>
        <span className="sr-only" aria-live="polite">
          {cursor && cursorLabel(rush, cursor)}
        </span>
        <div ref={clawsRef} className="board-claws" aria-hidden="true" />
        <canvas ref={canvasRef} className="board-fx" aria-hidden="true" />
      </div>
    </div>
  );
}

/** 낭독기가 읽어 줄 고른 자리. */
function cursorLabel(rush: Rush, { r, c, held }: { r: number; c: number; held: boolean }) {
  const tile = rush.tileAt(r, c);
  const name = tile ? ANIMAL_NAME[tile.animal] : "빈칸";
  return `${r + 1}줄 ${c + 1}칸 ${name}${held ? ", 골랐어요" : ""}`;
}

/** 남은 시간을 보여 주는 전구. 판이 열리는 동안 차례로 켜진다. */
function TimeBulbs({ rush, fever }: { rush: Rush; fever: boolean }) {
  const left = useHud(rush, (hud) => hud.timeLeft);
  const ready = useHud(rush, (hud) => hud.phase === "ready");
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setAwake(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const mood = ready ? "wake" : left <= 10 ? "hurry" : fever ? "party" : "";
  return <Bulbs lit={awake ? left : 0} className={mood} />;
}

const TileView = memo(function TileView({
  tile,
  rush,
  nudge,
}: {
  tile: Tile;
  rush: Rush;
  nudge: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const motion = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (tile.state !== "fall" && tile.state !== "swap") return;
    const elapsed = rush.time() - tile.start;
    if (elapsed >= tile.ms) return;
    motion.current?.cancel();
    const falling = tile.state === "fall";
    motion.current = outer.current!.animate(
      [{ transform: at(tile.fromC, tile.fromR) }, { transform: at(tile.c, tile.r) }],
      {
        duration: tile.ms,
        delay: -elapsed,
        easing: falling ? FALL_EASE : SWAP_EASE,
        fill: "backwards",
      },
    );
    if (!falling || isStill()) return;
    const weight = Math.min(1, (tile.r - tile.fromR) / 4) * 0.5 + 0.5;
    inner.current!.animate(
      [
        { transform: "none" },
        { transform: `scale(${1 + 0.09 * weight}, ${1 - 0.13 * weight})`, offset: 0.3 },
        { transform: `scale(${1 - 0.03 * weight}, ${1 + 0.05 * weight})`, offset: 0.65 },
        { transform: "none" },
      ],
      { duration: 210, delay: tile.ms - elapsed, easing: "ease-out" },
    );
  }, [tile, rush]);

  const [nx, ny] = nudge ? nudge.split(" ") : ["0", "0"];
  const clearing = tile.state === "clear";
  return (
    <div
      ref={outer}
      data-id={tile.id}
      className={`tile animal-${tile.animal} ${clearing ? "matched" : ""}`}
      style={{ transform: at(tile.c, tile.r) }}
    >
      <div
        ref={inner}
        className={`tile-body ${tile.special === "none" ? "" : `lit ${tile.special}`} ${nudge ? "nudge" : ""} ${tile.state === "morph" ? "morph" : ""}`}
        style={
          clearing
            ? { animation: `tile-pop ${CLEAR_MS}ms ${tile.popDelay}ms both` }
            : nudge
              ? ({ "--nx": nx, "--ny": ny } as React.CSSProperties)
              : undefined
        }
      >
        {tile.special !== "none" && <span className={`mark-ring ${tile.special}`} />}
        <img
          {...tileImg[tile.animal]}
          sizes={TILE_SIZES}
          alt={ANIMAL_NAME[tile.animal]}
          draggable={false}
          decoding="sync"
        />
        <SpecialMark special={tile.special} />
      </div>
    </div>
  );
});
