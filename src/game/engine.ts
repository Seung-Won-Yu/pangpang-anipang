export const ROWS = 7;
export const COLS = 7;
export const ANIMALS = ["puppy", "cat", "rabbit", "bear", "panda", "chick"] as const;
export type Animal = (typeof ANIMALS)[number];
export type Special = "none" | "smile" | "rainbow" | "claw" | "coin" | "time";
export type RandomSource = () => number;

export interface Cell {
  id: number;
  animal: Animal;
  special: Special;
}

/** 판정에서 빼야 하는 칸(터지는 중 등)은 null로 둔 보드. */
export type Grid = (Cell | null)[][];
export type Pos = [number, number];
interface Move {
  from: Pos;
  to: Pos;
  size: number;
}

/** 같은 씨앗이면 늘 같은 순서로 나오는 난수 */
export function createSeededRandom(seed: string): RandomSource {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 1;
const newId = () => nextId++;

const rand = <T>(arr: readonly T[], random: RandomSource = Math.random): T =>
  arr[Math.floor(random() * arr.length)];

export function makeCell(random: RandomSource, animals: readonly Animal[] = ANIMALS): Cell {
  return { id: newId(), animal: rand(animals, random), special: "none" };
}

export function createBoard(
  random: RandomSource = Math.random,
  animals: readonly Animal[] = ANIMALS,
): Cell[][] {
  let board: Cell[][];
  do {
    board = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => makeCell(random, animals)),
    );
    // strip starting matches
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        while (
          (c >= 2 &&
            board[r][c].animal === board[r][c - 1].animal &&
            board[r][c].animal === board[r][c - 2].animal) ||
          (r >= 2 &&
            board[r][c].animal === board[r - 1][c].animal &&
            board[r][c].animal === board[r - 2][c].animal)
        ) {
          board[r][c] = makeCell(random, animals);
        }
      }
    }
  } while (!hasAnyMove(board));
  return board;
}

export function findMatches(board: Grid): boolean[][] {
  const m = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const same = (a: Cell | null, b: Cell | null) =>
    a !== null && b !== null && a.animal === b.animal;
  // horizontal
  for (let r = 0; r < ROWS; r++) {
    let run = 1;
    for (let c = 1; c <= COLS; c++) {
      if (c < COLS && same(board[r][c], board[r][c - 1])) {
        run++;
      } else {
        if (run >= 3) for (let k = 0; k < run; k++) m[r][c - 1 - k] = true;
        run = 1;
      }
    }
  }
  // vertical
  for (let c = 0; c < COLS; c++) {
    let run = 1;
    for (let r = 1; r <= ROWS; r++) {
      if (r < ROWS && same(board[r][c], board[r - 1][c])) {
        run++;
      } else {
        if (run >= 3) for (let k = 0; k < run; k++) m[r - 1 - k][c] = true;
        run = 1;
      }
    }
  }
  return m;
}

/** (r, c)를 지나는 가로·세로 줄 길이. 3칸 미만은 0으로 친다. */
function runSize(board: Grid, r: number, c: number): number {
  const animal = board[r][c]?.animal;
  if (!animal) return 0;
  const reach = (dr: number, dc: number) => {
    let n = 0;
    for (let y = r + dr, x = c + dc; board[y]?.[x]?.animal === animal; y += dr, x += dc) n++;
    return n;
  };
  const across = 1 + reach(0, -1) + reach(0, 1);
  const down = 1 + reach(-1, 0) + reach(1, 0);
  return (across >= 3 ? across : 0) + (down >= 3 ? down : 0);
}

/** 매치가 되는 교환 중 가장 많이 터지는 수. 없으면 null. */
export function findBestMove(board: Grid): Move | null {
  let best: Move | null = null;
  for (let r = ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < COLS; c++) {
      for (const [nr, nc] of [
        [r, c + 1],
        [r + 1, c],
      ]) {
        const a = board[r][c];
        const b = board[nr]?.[nc];
        if (!a || !b || a.animal === b.animal) continue;
        board[r][c] = b;
        board[nr][nc] = a;
        const here = runSize(board, r, c);
        const there = runSize(board, nr, nc);
        board[r][c] = a;
        board[nr][nc] = b;
        const size = here + there;
        if (!size || (best && best.size >= size)) continue;
        // 줄을 완성하는 쪽 블록을 미는 방향으로 안내한다
        best =
          there >= here
            ? { from: [r, c], to: [nr, nc], size }
            : { from: [nr, nc], to: [r, c], size };
      }
    }
  }
  return best;
}

function hasAnyMove(board: Grid): boolean {
  return findBestMove(board) !== null;
}

/** 지금 보드에 있는 동물. */
const present = (board: Grid) =>
  ANIMALS.filter((animal) => board.some((row) => row.some((cell) => cell?.animal === animal)));

/** Expand cleared cells based on special blocks they touch. */
export function expandSpecials(
  board: Grid,
  baseCleared: boolean[][],
  fever: boolean,
  random: RandomSource = Math.random,
  rainbowTargets?: ReadonlyMap<number, Animal>,
  wideClaw = false,
): { cleared: boolean[][]; specialsTriggered: number; coinHits: number; timeHits: number } {
  const cleared = baseCleared.map((row) => row.slice());
  let specialsTriggered = 0;
  let coinHits = 0;
  let timeHits = 0;
  // iterate until stable
  let changed = true;
  const processed = new Set<number>();
  while (changed) {
    changed = false;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!cleared[r][c]) continue;
        const cell = board[r][c];
        if (!cell || processed.has(cell.id)) continue;
        processed.add(cell.id);
        if (cell.special === "smile" || (wideClaw && cell.special === "claw")) {
          if (cell.special === "smile") specialsTriggered++;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const nr = r + dr,
                nc = c + dc;
              if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !cleared[nr][nc]) {
                cleared[nr][nc] = true;
                changed = true;
              }
            }
        }
        if (cell.special === "rainbow") {
          specialsTriggered++;
          const target = rainbowTargets?.get(cell.id) ?? rand(present(board), random);
          for (let nr = 0; nr < ROWS; nr++)
            for (let nc = 0; nc < COLS; nc++) {
              if (!cleared[nr][nc] && board[nr][nc]?.animal === target) {
                cleared[nr][nc] = true;
                changed = true;
              }
            }
        } else if (cell.special === "claw") {
          specialsTriggered++;
          for (let nr = 0; nr < ROWS; nr++)
            if (!cleared[nr][c]) {
              cleared[nr][c] = true;
              changed = true;
            }
          for (let nc = 0; nc < COLS; nc++)
            if (!cleared[ROWS - 1][nc]) {
              cleared[ROWS - 1][nc] = true;
              changed = true;
            }
        } else if (cell.special === "coin") {
          coinHits++;
        } else if (cell.special === "time") {
          timeHits++;
        }
      }
    }
  }
  // 피버에는 위아래와 양옆까지 함께 뽑는다. 특수 인형은 제 차례에 쓰도록 남긴다
  if (fever) {
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (baseCleared[r][c]) {
          for (const [dr, dc] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            const nr = r + dr,
              nc = c + dc;
            if (board[nr]?.[nc]?.special === "none") cleared[nr][nc] = true;
          }
        }
      }
  }
  return { cleared, specialsTriggered, coinHits, timeHits };
}

/** 이은 모양이 무엇을 만드는지 정한다. 한 줄 5개는 캡슐, 꺾인 5개는 집게, 4개는 웃는 인형. */
export function specialFromMatch(cells: readonly Pos[]): Special {
  if (cells.length < 4) return "none";
  if (cells.length === 4) return "smile";
  const longest = (line: 0 | 1) =>
    Math.max(
      ...cells.map((from) => {
        let n = 1;
        const step = (k: number) =>
          cells.some((to) => to[line] === from[line] && to[1 - line] === from[1 - line] + k);
        while (step(n)) n++;
        return n;
      }),
    );
  return longest(0) >= 5 || longest(1) >= 5 ? "rainbow" : "claw";
}

/** Find connected match groups in cleared map. */
export function matchGroups(
  board: Grid,
  cleared: boolean[][],
): { cells: [number, number][]; animal: Animal }[] {
  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const groups: { cells: [number, number][]; animal: Animal }[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!cleared[r][c] || visited[r][c]) continue;
      const animal = board[r][c]?.animal;
      if (!animal) continue;
      const stack: [number, number][] = [[r, c]];
      const cells: [number, number][] = [];
      while (stack.length) {
        const [cr, cc] = stack.pop()!;
        if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) continue;
        if (visited[cr][cc] || !cleared[cr][cc]) continue;
        if (board[cr][cc]?.animal !== animal) continue;
        visited[cr][cc] = true;
        cells.push([cr, cc]);
        stack.push([cr + 1, cc], [cr - 1, cc], [cr, cc + 1], [cr, cc - 1]);
      }
      if (cells.length >= 3) groups.push({ cells, animal });
    }
  }
  return groups;
}
