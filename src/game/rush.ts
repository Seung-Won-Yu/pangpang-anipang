/**
 * 60초 러시의 실시간 진행을 맡는다.
 *
 * - React 밖에서 돌아가고, 화면은 `subscribeBoard`/`subscribeHud`로 바뀐 부분만 받는다.
 * - 칸마다 상태(idle/swap/fall/clear/morph)를 따로 가져서 한쪽이 터지는 동안 다른 쪽을 밀 수 있다.
 * - 떨어지는 거리 y는 경과 시간 t에 대해 y = (t / FALL_MS)² 이다. 도중에 더 떨어지게 돼도
 *   출발 시각과 출발 줄만 같으면 움직임이 끊기지 않는다.
 */
import {
  COLS,
  ROWS,
  type Animal,
  type Cell,
  type Grid,
  type Pos,
  type RandomSource,
  type Special,
  createBoard,
  expandSpecials,
  findBestMove,
  findMatches,
  makeCell,
  matchGroups,
  specialFromMatch,
} from "./engine";
import type { Mark } from "./goals";
import {
  FEVER_CELLS,
  FEVER_GOOD_STEP,
  FEVER_STEP,
  FREE_BOOSTERS,
  GAME_SECONDS,
  MAX_CLAWS,
  MAX_LUCKY_TIMES,
  NO_PERK,
  OWNED_PER_RUN,
  CLAW_GAUGE_PER_CELL,
  CLAW_GAUGE_SPECIAL_BONUS,
  type BoosterKey,
  type Mission,
  type RunBoosters,
  type RunPerk,
  type RunStats,
  comboBonus,
  comboPower,
  comboWindowMs,
  emptyRunStats,
  missionProgress,
  skillScore,
} from "./rules";

export const SWAP_MS = 130;
export const CLEAR_MS = 190;
/** 한 칸 떨어지는 시간. n칸은 √n배. */
export const FALL_MS = 112;
const RIPPLE_MS = 32;
const MAX_RIPPLE_MS = 230;
/** 집게가 한 칸을 훑는 시간 */
export const SWEEP_MS = 22;
/** 합쳐지기 직전에 숨을 고르는 시간 */
export const FUSE_MS = 130;
/** 이만큼 멈춰 있으면 밀 곳을 알려 준다. 그 전에는 스스로 고르게 둔다 */
const HINT_MS = 5000;
const QUEUE_MS = 420;
const MAX_SECONDS = GAME_SECONDS + 10;

type TileState = "idle" | "swap" | "fall" | "clear" | "morph";

export interface Tile extends Cell {
  r: number;
  c: number;
  state: TileState;
  /** 움직임의 출발 칸과 출발 시각(엔진 시계), 걸리는 시간 */
  fromR: number;
  fromC: number;
  start: number;
  ms: number;
  popDelay: number;
  chain: number;
}

export interface Hud {
  phase: "ready" | "play" | "closing" | "done";
  count: number;
  paused: boolean;
  resuming: boolean;
  timeLeft: number;
  endAt: number;
  score: number;
  combo: number;
  maxCombo: number;
  comboUntil: number;
  comboSpan: number;
  fever: boolean;
  feverUntil: number;
  feverCharge: number;
  feverCount: number;
  clawGauge: number;
  claws: number;
  missionValue: number;
  missionDone: boolean;
  /** 미션을 마쳐 받은 점수 */
  missionBonus: number;
  boosters: RunBoosters;
  /** 해머를 들고 깰 블록을 고르는 중 */
  aiming: boolean;
  hint: { from: Pos; to: Pos } | null;
  /** 비교할 판(내 최고 기록이나 대전 상대)의 같은 시각 점수와의 차이. 없으면 null */
  paceGap: number | null;
}

export interface PopCell {
  r: number;
  c: number;
  animal: Animal;
  special: Special;
  delay: number;
}

export type RushFx =
  | { type: "count"; count: number }
  | { type: "go" }
  | { type: "swap" }
  | { type: "miss"; ids: [number, number]; dr: number; dc: number }
  | {
      type: "pop";
      cells: PopCell[];
      at: Pos;
      gained: number;
      combo: number;
      fever: boolean;
      power: number;
      created: Special;
      /** 내려오는 집게의 세로줄과 출발 시각 */
      drops: { c: number; delay: number }[];
    }
  | { type: "land"; rows: number }
  | { type: "spawn"; at: Pos; special: Special }
  | { type: "fever"; on: boolean }
  | { type: "time"; added: number; lucky: boolean }
  | { type: "aim" }
  | { type: "smash" }
  | { type: "warn"; left: number }
  | { type: "mission" }
  | { type: "mark"; text: string }
  | { type: "lead"; ahead: boolean }
  | { type: "fuse"; ids: [number, number]; at: Pos }
  | { type: "shuffle"; auto: boolean }
  | { type: "timeup" }
  | { type: "lastpull"; bonus: number };

export interface RushResult {
  score: number;
  maxCombo: number;
  feverCount: number;
  stats: RunStats;
  missionDone: boolean;
  /** 1초마다 남긴 점수. 신기록이면 다음 판의 비교 대상이 된다. */
  trail: number[];
}

interface RushOptions {
  random: RandomSource;
  mission: Mission;
  specialsUnlocked: boolean;
  counts: number;
  /** 1초마다의 점수를 견줄 판 */
  pace: readonly number[] | null;
  /** 견주는 판을 앞지르거나 따라잡힐 때 알린다 */
  duel?: boolean;
  /** 점수가 넘으면 한 번씩 알리는 자리. 낮은 점수부터 적는다. */
  marks?: readonly Mark[];
  /** 대표 동물과 스테이지 기계가 주는 도움 */
  perk?: RunPerk;
  /** 이 판에 나오는 동물 */
  animals?: readonly Animal[];
  /** 처음부터 놓여 있는 특수 블록 */
  gifts?: readonly Special[];
  /** 가진 도움 아이템. 공짜로 주는 것을 다 쓴 뒤에 쓰고, 쓸 때마다 onSpend로 알린다. */
  owned?: Partial<RunBoosters>;
  onSpend?: (kind: BoosterKey) => void;
  /** 멈춘 지 얼마 만에 밀 곳을 알려 줄지 */
  hintMs?: number;
  onMove: (from: Pos, dir: "up" | "down" | "left" | "right") => void;
  onEnd: (result: RushResult) => void;
  now?: () => number;
}

interface Task {
  at: number;
  run: () => void;
}
interface Blast {
  depth: number;
  groups: number;
  baseCells: number;
  perCell: number;
  comboRate: number;
  created: { r: number; c: number; animal: Animal; special: Special }[];
  targets?: Map<number, Animal>;
  /** 물결이 퍼지기 시작하는 칸. 없으면 처음 터진 칸들 */
  origins?: Pos[];
  /** 터지기 전에 기다리는 시간 */
  hold?: number;
}

const POWERS = new Set<Special>(["smile", "rainbow", "claw"]);

const mask = () => Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));

export class Rush {
  hud: Hud;
  readonly mission: Mission;
  readonly perk: RunPerk;
  /** 집게 게이지와 보너스 블록이 나오는 판인지 */
  readonly bonus: boolean;
  stats: RunStats = emptyRunStats();
  tiles: readonly Tile[] = [];

  private grid: (Tile | null)[][] = [];
  private tasks: Task[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hudSubs = new Set<() => void>();
  private boardSubs = new Set<() => void>();
  private fxSubs = new Set<(fx: RushFx) => void>();
  private hudDirty = false;
  private boardDirty = false;
  private columnDepth = Array<number>(COLS).fill(1);
  private landings = new Set<number>();
  private queued: { id: number; dr: number; dc: number; until: number } | null = null;
  private shuffleRequested = false;
  private frozenMatches = false;
  private tickToken = 0;
  private hintToken = 0;
  private timeDrops = 0;
  private luckyTimes = 0;
  private free: RunBoosters = { ...FREE_BOOSTERS };
  private trail: number[] = [0];
  private marksPassed = 0;
  private lead: { ahead: boolean; at: number } | null = null;
  private originAt: number;
  private pausedAt: number | null = null;
  private dead = false;
  private started = false;
  private now: () => number;

  constructor(private options: RushOptions) {
    this.now = options.now ?? (() => performance.now());
    this.originAt = this.now();
    this.mission = options.mission;
    this.perk = options.perk ?? NO_PERK;
    this.bonus = options.specialsUnlocked;
    const stock = (kind: BoosterKey) =>
      FREE_BOOSTERS[kind] + Math.min(OWNED_PER_RUN, options.owned?.[kind] ?? 0);
    this.hud = {
      phase: "ready",
      count: options.counts,
      paused: false,
      resuming: false,
      timeLeft: GAME_SECONDS,
      endAt: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      comboUntil: 0,
      comboSpan: 1,
      fever: false,
      feverUntil: 0,
      feverCharge: 0,
      feverCount: 0,
      clawGauge: 0,
      claws: 0,
      missionValue: 0,
      missionDone: false,
      missionBonus: 0,
      boosters: {
        hint: stock("hint"),
        shuffle: stock("shuffle"),
        timePlus: stock("timePlus"),
        hammer: stock("hammer"),
      },
      aiming: false,
      hint: null,
      paceGap: null,
    };
    this.grid = createBoard(options.random, options.animals).map((row, r) =>
      row.map((cell, c) => ({
        ...cell,
        r,
        c,
        state: "fall",
        fromR: r - ROWS - 1,
        fromC: c,
        start: c * 34 + (ROWS - 1 - r) * 20,
        ms: FALL_MS * Math.sqrt(ROWS + 1),
        popDelay: 0,
        chain: 0,
      })),
    );
    const spots = this.grid.flat() as Tile[];
    for (const special of options.gifts ?? []) {
      const [tile] = spots.splice(Math.floor(options.random() * spots.length), 1);
      tile.special = special;
    }
    this.snapshot();
    this.countClaws();
  }

  // ---- 구독 ----

  subscribeHud = (fn: () => void) => {
    this.hudSubs.add(fn);
    return () => void this.hudSubs.delete(fn);
  };
  subscribeBoard = (fn: () => void) => {
    this.boardSubs.add(fn);
    return () => void this.boardSubs.delete(fn);
  };
  subscribeFx = (fn: (fx: RushFx) => void) => {
    this.fxSubs.add(fn);
    return () => void this.fxSubs.delete(fn);
  };
  getHud = () => this.hud;
  getTiles = () => this.tiles;

  // ---- 시계 ----

  /** 멈춘 시간을 뺀 진행 시각(ms). */
  time() {
    return (this.pausedAt ?? this.now()) - this.originAt;
  }

  private after(delay: number, run: () => void) {
    this.tasks.push({ at: this.time() + delay, run });
  }

  private pump = () => {
    if (this.dead || this.pausedAt !== null) return;
    for (;;) {
      const now = this.time() + 1;
      let next = -1;
      for (let i = 0; i < this.tasks.length; i++)
        if (this.tasks[i].at <= now && (next < 0 || this.tasks[i].at < this.tasks[next].at))
          next = i;
      if (next < 0) break;
      const [task] = this.tasks.splice(next, 1);
      task.run();
    }
    this.flush();
  };

  private flush() {
    if (this.dead) return;
    if (this.boardDirty) {
      this.boardDirty = false;
      this.snapshot();
      this.boardSubs.forEach((fn) => fn());
    }
    if (this.hudDirty) {
      this.hudDirty = false;
      this.hudSubs.forEach((fn) => fn());
    }
    clearTimeout(this.timer);
    if (this.pausedAt !== null || !this.tasks.length) return;
    const next = Math.min(...this.tasks.map((task) => task.at));
    this.timer = setTimeout(this.pump, Math.max(0, next - this.time()));
  }

  private snapshot() {
    // DOM 순서가 바뀌면 진행 중인 애니메이션이 끊기므로 id 순서를 유지한다
    this.tiles = this.grid
      .flat()
      .filter((tile): tile is Tile => tile !== null)
      .sort((a, b) => a.id - b.id);
  }

  private set(patch: Partial<Hud>) {
    this.hud = { ...this.hud, ...patch };
    this.hudDirty = true;
    const { marks = [] } = this.options;
    while (this.marksPassed < marks.length && this.hud.score >= marks[this.marksPassed].at)
      this.emit({ type: "mark", text: marks[this.marksPassed++].text });
  }

  private emit(fx: RushFx) {
    this.fxSubs.forEach((fn) => fn(fx));
  }

  private put(tile: Tile) {
    this.grid[tile.r][tile.c] = tile;
    this.boardDirty = true;
  }

  private find(id: number) {
    for (const row of this.grid) for (const tile of row) if (tile?.id === id) return tile;
    return null;
  }

  tileAt(r: number, c: number) {
    return this.grid[r]?.[c] ?? null;
  }

  // ---- 시작·멈춤·끝 ----

  start() {
    if (this.started || this.dead) return;
    this.started = true;
    this.originAt = this.now();
    const landed = Math.max(...this.grid.flat().map((tile) => tile!.start + tile!.ms));
    this.after(landed, () => {
      for (const tile of this.grid.flat()) if (tile) tile.state = "idle";
      this.emit({ type: "land", rows: ROWS });
    });
    const beat = this.options.counts > 1 ? 560 : 780;
    const step = (count: number) => {
      if (count > 0) {
        this.set({ count });
        this.emit({ type: "count", count });
        this.after(beat, () => step(count - 1));
        return;
      }
      this.set({ phase: "play", count: 0, endAt: this.time() + GAME_SECONDS * 1000 });
      this.emit({ type: "go" });
      this.tick();
      this.armHint(700);
    };
    step(this.options.counts);
    this.flush();
  }

  pause() {
    if (this.dead) return;
    // 이어서 하려는 참에 화면을 벗어나면 다시 멈춘 채로 둔다
    if (this.hud.resuming) {
      clearTimeout(this.timer);
      this.set({ resuming: false });
      this.flush();
    }
    if (this.pausedAt !== null) return;
    if (this.hud.phase !== "play" && this.hud.phase !== "ready") return;
    this.pausedAt = this.now();
    clearTimeout(this.timer);
    this.set({ paused: true, resuming: false });
    this.flush();
  }

  resume() {
    if (this.pausedAt === null || this.hud.resuming) return;
    this.set({ resuming: true });
    this.flush();
    this.timer = setTimeout(() => {
      if (this.pausedAt === null || this.dead) return;
      this.originAt += this.now() - this.pausedAt;
      this.pausedAt = null;
      this.set({ paused: false, resuming: false });
      this.flush();
    }, 700);
  }

  destroy() {
    this.dead = true;
    clearTimeout(this.timer);
    this.tasks = [];
    this.hudSubs.clear();
    this.boardSubs.clear();
    this.fxSubs.clear();
  }

  private tick() {
    const token = ++this.tickToken;
    const step = () => {
      if (token !== this.tickToken) return;
      const left = this.hud.endAt - this.time();
      if (left <= 1) {
        this.timeUp();
        return;
      }
      const timeLeft = Math.ceil((left - 2) / 1000);
      if (timeLeft !== this.hud.timeLeft) {
        // 시간을 더 얻은 판도 있으므로 남은 시간이 아니라 지나간 초로 비교한다
        this.trail.push(this.hud.score);
        const rival = this.options.pace?.[this.trail.length - 1];
        this.set({ timeLeft, paceGap: rival === undefined ? null : this.hud.score - rival });
        if (this.options.duel) this.watchLead();
        if (timeLeft <= 5 || timeLeft === 10) this.emit({ type: "warn", left: timeLeft });
      }
      // 초 경계에 바로 걸치면 같은 시각에 다시 불리므로 다음 초로 넘긴다
      const rest = left % 1000;
      this.after(rest < 4 && left >= 1000 ? rest + 1000 : rest, step);
    };
    step();
  }

  /** 엎치락뒤치락할 때마다 떠들지 않게 처음 8초와 바뀐 뒤 6초는 조용히 있는다. */
  private watchLead() {
    const { paceGap } = this.hud;
    const at = this.trail.length;
    if (!paceGap || at < 8) return;
    const ahead = paceGap > 0;
    if (this.lead && (this.lead.ahead === ahead || at - this.lead.at < 6)) return;
    if (this.lead) this.emit({ type: "lead", ahead });
    this.lead = { ahead, at };
  }

  private addTime(seconds: number, lucky = false) {
    const endAt = Math.min(this.hud.endAt + seconds * 1000, this.time() + MAX_SECONDS * 1000);
    this.set({ endAt });
    this.emit({ type: "time", added: seconds, lucky });
    if (this.hud.phase === "play") this.tick();
  }

  private timeUp() {
    this.tickToken++;
    this.hintToken++;
    this.queued = null;
    this.set({ phase: "closing", timeLeft: 0, hint: null, aiming: false });
    this.emit({ type: "timeup" });
    // 연쇄가 길어져도 결과 화면이 늦어지지 않게 한다
    this.after(2600, () => {
      this.frozenMatches = true;
    });
    if (this.isIdle()) this.finale();
  }

  private finaleStarted = false;

  private finale() {
    if (this.finaleStarted) return;
    this.finaleStarted = true;
    this.frozenMatches = true;
    const loaded = this.grid.flat().filter((tile) => tile && tile.special !== "none") as Tile[];
    if (!loaded.length) {
      this.after(260, () => this.finish());
      return;
    }
    const seed = mask();
    loaded.forEach((tile) => (seed[tile.r][tile.c] = true));
    const { cleared, coinHits } = expandSpecials(
      this.view(true),
      seed,
      false,
      this.options.random,
      undefined,
      this.perk.wideClaw,
    );
    const cells = cleared.flat().filter(Boolean).length;
    // 끝까지 남긴 특수 인형은 콤보가 길수록 크게 쳐 준다. 지금 쓸지 남길지 고르게 하려는 것이다
    const bonus =
      cells * 50 +
      coinHits * this.perk.coinValue +
      Math.round(loaded.length * skillScore(this.hud.combo));
    this.set({ score: this.hud.score + bonus });
    const step = Math.min(110, 700 / loaded.length);
    const { wait, ids } = this.pop(cleared, (r, c) =>
      Math.min(
        ...loaded.map(
          (tile, i) => i * step + Math.max(Math.abs(tile.r - r), Math.abs(tile.c - c)) * RIPPLE_MS,
        ),
      ),
    );
    this.emit({ type: "lastpull", bonus });
    const drops = loaded.flatMap((tile, i) =>
      tile.special === "claw" ? [{ c: tile.c, delay: i * step }] : [],
    );
    this.emitPop(cleared, [3, 3], bonus, 0, loaded.length + 2, "none", drops);
    this.after(wait, () => {
      this.removeCleared(ids, 1, []);
      this.gravity();
      this.after(520, () => this.finish());
    });
  }

  private finish() {
    this.set({ phase: "done" });
    this.flush();
    this.options.onEnd({
      score: this.hud.score,
      maxCombo: this.hud.maxCombo,
      feverCount: this.hud.feverCount,
      stats: this.stats,
      missionDone: this.hud.missionDone,
      trail: [...this.trail, this.hud.score],
    });
  }

  // ---- 입력 ----

  /** 블록을 한 칸 민다. 아직 움직이는 중이면 잠깐 기억해 뒀다가 멈추는 즉시 민다. */
  move(id: number, dr: number, dc: number): boolean {
    if (this.hud.phase !== "play" || this.pausedAt !== null) return false;
    const a = this.find(id);
    if (!a || a.state === "clear" || !this.inside(a.r + dr, a.c + dc)) return false;
    const b = this.grid[a.r + dr][a.c + dc];
    if (a.state === "idle" && b?.state === "idle") this.swap(a, b, dr, dc);
    else this.queued = { id, dr, dc, until: this.time() + QUEUE_MS };
    this.flush();
    return true;
  }

  /** 집게·캡슐은 눌러서 바로 터뜨린다. 해머를 들었으면 어떤 블록이든 깬다. */
  tap(id: number): boolean {
    if (this.hud.phase !== "play" || this.pausedAt !== null) return false;
    const tile = this.find(id);
    if (!tile || tile.state !== "idle") return false;
    if (this.hud.aiming) {
      this.set({ aiming: false });
      this.spend("hammer");
      this.emit({ type: "smash" });
    } else if (tile.special !== "claw" && tile.special !== "rainbow") return false;
    this.detonate([tile]);
    this.settle();
    this.flush();
    return true;
  }

  boost(kind: BoosterKey) {
    if (this.hud.phase !== "play" || this.pausedAt !== null || this.hud.boosters[kind] <= 0) return;
    if (kind === "hint" && !this.showHint()) return;
    if (kind === "shuffle") {
      if (this.shuffleRequested) return;
      this.shuffleRequested = true;
      if (this.isIdle()) this.reshuffle(false);
    }
    if (kind === "timePlus") this.addTime(3);
    if (kind === "hammer") {
      // 깰 블록을 누를 때 쓴 것으로 친다. 다시 누르면 내려놓는다
      this.set({ aiming: !this.hud.aiming });
      if (this.hud.aiming) this.emit({ type: "aim" });
    } else this.spend(kind);
    this.flush();
  }

  private spend(kind: BoosterKey) {
    this.set({ boosters: { ...this.hud.boosters, [kind]: this.hud.boosters[kind] - 1 } });
    if (this.free[kind] > 0) this.free[kind]--;
    else this.options.onSpend?.(kind);
  }

  private inside(r: number, c: number) {
    return r >= 0 && r < ROWS && c >= 0 && c < COLS;
  }

  private swap(a: Tile, b: Tile, dr: number, dc: number) {
    this.clearHint();
    this.options.onMove([a.r, a.c], dr < 0 ? "up" : dr > 0 ? "down" : dc < 0 ? "left" : "right");
    this.emit({ type: "swap" });
    this.cross(a, b);
    this.after(SWAP_MS, () => this.endSwap(a.id, b.id, dr, dc));
  }

  private cross(a: Tile, b: Tile) {
    const start = this.time();
    const go = (tile: Tile, to: Tile): Tile => ({
      ...tile,
      r: to.r,
      c: to.c,
      fromR: tile.r,
      fromC: tile.c,
      state: "swap",
      start,
      ms: SWAP_MS,
      chain: 0,
    });
    const [na, nb] = [go(a, b), go(b, a)];
    this.put(na);
    this.put(nb);
  }

  private endSwap(idA: number, idB: number, dr: number, dc: number) {
    const a = this.find(idA);
    const b = this.find(idB);
    if (!a || !b) return;
    a.state = "idle";
    b.state = "idle";
    if (POWERS.has(a.special) && POWERS.has(b.special) && this.hud.phase === "play") {
      this.fuse(a, b);
      this.settle();
      return;
    }
    const rainbows = [a, b].filter((tile) => tile.special === "rainbow");
    if (rainbows.length && this.hud.phase === "play") {
      this.detonate(
        rainbows,
        new Map(rainbows.map((tile) => [tile.id, tile === a ? b.animal : a.animal])),
      );
      this.settle();
      return;
    }
    const view = this.view(false);
    const matched = findMatches(view);
    const works =
      matched[a.r][a.c] || matched[b.r][b.c] || this.hasHoleBelow(a) || this.hasHoleBelow(b);
    if (!works) {
      this.emit({ type: "miss", ids: [idA, idB], dr, dc });
      this.cross(a, b);
      this.after(SWAP_MS, () => {
        for (const id of [idA, idB]) {
          const tile = this.find(id);
          if (tile?.state === "swap") tile.state = "idle";
        }
        this.settle();
      });
      return;
    }
    this.settle([idA, idB]);
  }

  private hasHoleBelow(tile: Tile) {
    for (let r = tile.r + 1; r < ROWS; r++) if (!this.grid[r][tile.c]) return true;
    return false;
  }

  // ---- 판정 ----

  /** 판정용 보드. idleOnly면 멈춰 있는 칸만, 아니면 터지는 칸만 빼고 본다. */
  private view(idleOnly: boolean): Grid {
    return this.grid.map((row) =>
      row.map((tile) =>
        tile && (idleOnly ? tile.state === "idle" : tile.state !== "clear") ? tile : null,
      ),
    );
  }

  isIdle() {
    return this.grid.every((row) => row.every((tile) => tile?.state === "idle"));
  }

  private settle(moved: number[] = []) {
    if (!this.frozenMatches) {
      const view = this.view(false);
      const groups = matchGroups(view, findMatches(view)).filter((group) =>
        // 아직 떨어지는 칸이 낀 줄은 다 내려온 뒤에 한꺼번에 터뜨린다
        group.cells.every(([r, c]) => this.grid[r][c]?.state === "idle"),
      );
      if (groups.length) this.clearGroups(groups, moved);
    }
    this.gravity();
    for (const tile of this.grid.flat()) if (tile?.state === "idle") tile.chain = 0;

    if (this.queued) {
      const { id, dr, dc, until } = this.queued;
      const a = this.find(id);
      const b = a && this.inside(a.r + dr, a.c + dc) ? this.grid[a.r + dr][a.c + dc] : null;
      if (this.time() > until || !a || a.state === "clear") this.queued = null;
      else if (a.state === "idle" && b?.state === "idle" && this.hud.phase === "play") {
        this.queued = null;
        this.swap(a, b, dr, dc);
      }
    }

    if (!this.isIdle()) return;
    if (this.hud.phase === "closing") {
      this.finale();
      return;
    }
    if (this.hud.phase !== "play") return;
    if (this.shuffleRequested) this.reshuffle(false);
    else if (!findBestMove(this.view(true)) && !this.tappable()) this.reshuffle(true);
    else this.armHint(this.options.hintMs ?? HINT_MS);
  }

  private clearGroups(groups: { cells: Pos[]; animal: Animal }[], moved: number[]) {
    const seed = mask();
    const created: Blast["created"] = [];
    let depth = 0;
    let baseCells = 0;
    for (const { cells, animal } of groups) {
      const tiles = cells.map(([r, c]) => this.grid[r][c]!);
      cells.forEach(([r, c]) => (seed[r][c] = true));
      baseCells += cells.length;
      depth = Math.max(depth, ...tiles.map((tile) => tile.chain));
      const special = this.upgrade(specialFromMatch(cells));
      if (special === "none") continue;
      // 방금 민 자리에 특수 블록이 생겨야 어디서 나왔는지 바로 보인다
      const plain = tiles.filter((tile) => tile.special === "none");
      const spot = plain.find((tile) => moved.includes(tile.id)) ?? plain[plain.length >> 1];
      if (spot) created.push({ r: spot.r, c: spot.c, animal, special });
    }
    if (created.length) {
      const count = (special: Special) => created.filter((item) => item.special === special).length;
      this.stats = {
        ...this.stats,
        specialCreates: this.stats.specialCreates + created.length,
        smileCreates: this.stats.smileCreates + count("smile"),
      };
    }
    this.blast(seed, {
      depth: depth + 1,
      groups: groups.length,
      baseCells,
      perCell: 30,
      comboRate: 0.5,
      created,
    });
  }

  private upgrade(special: Special): Special {
    if (special !== "smile" || !this.perk.rainbowChance) return special;
    // 웃는 인형을 만드는 미션을 방해하지 않는다
    if (this.mission.metric === "smileCreates" && !this.hud.missionDone) return special;
    return this.options.random() < this.perk.rainbowChance ? "rainbow" : special;
  }

  private detonate(tiles: Tile[], targets?: Map<number, Animal>) {
    const seed = mask();
    tiles.forEach((tile) => (seed[tile.r][tile.c] = true));
    this.blast(seed, {
      depth: 2,
      groups: 0,
      baseCells: 0,
      perCell: 35,
      comboRate: 0.55,
      created: [],
      targets,
    });
  }

  /** 특수 블록 둘을 맞바꾸면 합쳐서 더 크게 터진다. 기준은 밀어 넣은 칸(a). */
  private fuse(a: Tile, b: Tile) {
    const seed = mask();
    const targets = new Map<number, Animal>();
    const mark = (test: (tile: Tile) => boolean) => {
      for (const tile of this.grid.flat())
        if (tile?.state === "idle" && test(tile)) seed[tile.r][tile.c] = true;
    };
    seed[a.r][a.c] = seed[b.r][b.c] = true;
    const rainbow = [a, b].find((tile) => tile.special === "rainbow");
    if (a.special === "rainbow" && b.special === "rainbow") {
      mark(() => true);
    } else if (rainbow) {
      // 짝이 된 동물이 모두 같은 특수 블록으로 바뀌어 한꺼번에 터진다
      const { animal, special } = rainbow === a ? b : a;
      targets.set(rainbow.id, animal);
      for (const tile of this.grid.flat())
        if (tile?.state === "idle" && tile.animal === animal && tile.special === "none")
          this.put({ ...tile, special });
      mark((tile) => tile.animal === animal);
    } else {
      const smiles = [a, b].filter((tile) => tile.special === "smile").length;
      if (smiles) mark((tile) => Math.max(Math.abs(tile.r - a.r), Math.abs(tile.c - a.c)) <= 2);
      if (smiles < 2) mark((tile) => tile.r === a.r || tile.c === a.c);
    }
    this.emit({ type: "fuse", ids: [a.id, b.id], at: [a.r, a.c] });
    this.blast(seed, {
      depth: 2,
      groups: 0,
      baseCells: 0,
      perCell: 40,
      comboRate: 0.55,
      created: [],
      targets,
      origins: [[a.r, a.c]],
      hold: FUSE_MS,
    });
  }

  private blast(seed: boolean[][], blast: Blast) {
    this.clearHint();
    const fever = this.hud.fever;
    const { cleared, specialsTriggered, coinHits, timeHits } = expandSpecials(
      this.view(true),
      seed,
      fever,
      this.options.random,
      blast.targets,
      this.perk.wideClaw,
    );
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (cleared[r][c] && this.grid[r][c]?.state !== "idle") cleared[r][c] = false;
    const cells = cleared.flat().filter(Boolean).length;
    if (!cells) return;

    const combo = this.hud.combo + 1 + (this.hud.combo ? 0 : this.perk.startCombo);
    const base = cells * blast.perCell;
    // 길게 잇거나 두 줄을 한꺼번에 이은 매치. 아무 데나 셋씩 잇는 것보다 크게 쳐 준다
    const good = blast.created.length + (blast.groups >= 2 ? 1 : 0);
    // 저절로 이어진 연쇄는 운이므로 직접 민 매치에만 준다
    const skill = blast.depth === 1 ? Math.round(good * skillScore(combo)) : 0;
    const gained =
      (base +
        Math.floor(base * comboPower(combo) * blast.comboRate) +
        coinHits * this.perk.coinValue +
        skill +
        comboBonus(combo)) *
      (fever ? 2 : 1);

    this.stats = {
      ...this.stats,
      matchedCells: this.stats.matchedCells + cells,
      specialTriggers: this.stats.specialTriggers + specialsTriggered,
    };
    this.bumpCombo(combo, gained, good > 0);

    const seeds: Pos[] = [];
    seed.forEach((row, r) => row.forEach((on, c) => on && seeds.push([r, c])));
    const at =
      blast.origins?.[0] ??
      (seeds
        .reduce<Pos>((sum, [r, c]) => [sum[0] + r, sum[1] + c], [0, 0])
        .map((sum) => sum / seeds.length) as Pos);
    for (const spot of blast.created) cleared[spot.r][spot.c] = false;
    const ripple = (r: number, c: number) => {
      const far = Math.min(
        ...(blast.origins ?? seeds).map(([sr, sc]) => Math.max(Math.abs(sr - r), Math.abs(sc - c))),
      );
      return (blast.hold ?? 0) + Math.min(far * RIPPLE_MS, MAX_RIPPLE_MS);
    };
    const drops = this.grid
      .flat()
      .flatMap((tile) =>
        tile?.special === "claw" && cleared[tile.r][tile.c]
          ? [{ c: tile.c, delay: ripple(tile.r, tile.c) }]
          : [],
      );
    const { wait, ids } = this.pop(cleared, (r, c) => {
      const floor = r === ROWS - 1;
      // 집게는 위에서 내려와 세로줄을 훑고, 바닥에 닿으면 양옆으로 쓸어 간다
      const swept = drops
        .filter((drop) => drop.c === c || floor)
        .map((drop) => drop.delay + (r + (floor ? Math.abs(c - drop.c) : 0)) * SWEEP_MS);
      return seed[r][c] || !swept.length ? ripple(r, c) : Math.min(...swept);
    });
    for (const spot of blast.created)
      this.put({ ...this.grid[spot.r][spot.c]!, ...spot, state: "morph", popDelay: 0 });

    const created = blast.created.some((item) => item.special === "rainbow")
      ? "rainbow"
      : (blast.created[0]?.special ?? "none");
    this.emitPop(cleared, at, gained, combo, specialsTriggered, created, drops);
    if (timeHits && this.hud.phase === "play") this.addTime(3 * timeHits);
    if (blast.groups && blast.depth === 1) this.tryLuck();
    this.checkMission();

    this.after(wait, () => {
      this.removeCleared(ids, blast.depth, blast.created);
      if (blast.depth === 1 && blast.groups && this.bonus) {
        this.chargeClaw(blast.baseCells, blast.created.length);
        this.dropBonus(combo, blast.created.length);
      }
      this.settle();
    });
  }

  private tryLuck() {
    if (!this.perk.luckyTime || this.luckyTimes >= MAX_LUCKY_TIMES) return;
    if (this.hud.phase !== "play" || this.options.random() >= this.perk.luckyTime) return;
    this.luckyTimes++;
    this.addTime(3, true);
  }

  private pop(cleared: boolean[][], delayOf: (r: number, c: number) => number) {
    const ids = new Set<number>();
    let longest = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const tile = this.grid[r][c];
        if (!cleared[r][c] || !tile) continue;
        const popDelay = Math.round(delayOf(r, c));
        longest = Math.max(longest, popDelay);
        ids.add(tile.id);
        this.put({ ...tile, state: "clear", popDelay });
      }
    return { wait: CLEAR_MS + longest, ids };
  }

  private emitPop(
    cleared: boolean[][],
    at: Pos,
    gained: number,
    combo: number,
    power: number,
    created: Special,
    drops: { c: number; delay: number }[],
  ) {
    const cells: PopCell[] = [];
    const haul = { ...this.stats.haul };
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const tile = this.grid[r][c];
        if (!cleared[r][c] || !tile) continue;
        cells.push({ r, c, animal: tile.animal, special: tile.special, delay: tile.popDelay });
        haul[tile.animal]++;
      }
    this.stats = { ...this.stats, haul };
    const fever = this.hud.fever;
    this.emit({ type: "pop", cells, at, gained, combo, fever, power, created, drops });
  }

  private bumpCombo(combo: number, gained: number, good: boolean) {
    const span = comboWindowMs(combo) * this.perk.comboSpan;
    const comboUntil = this.time() + span;
    const again = this.perk.feverLuck > 0 && this.options.random() < this.perk.feverLuck;
    const step = (good ? FEVER_GOOD_STEP : FEVER_STEP) * this.perk.feverCharge * (again ? 2 : 1);
    const charge = this.hud.fever ? 0 : this.hud.feverCharge + step;
    this.set({
      score: this.hud.score + gained,
      combo,
      maxCombo: Math.max(this.hud.maxCombo, combo),
      comboUntil,
      comboSpan: span,
      feverCharge: charge,
    });
    this.watchCombo(comboUntil);

    if (charge < FEVER_CELLS) return;
    const feverUntil = this.time() + this.perk.feverMs;
    this.set({
      fever: true,
      feverUntil,
      feverCharge: 0,
      feverCount: this.hud.feverCount + 1,
    });
    this.emit({ type: "fever", on: true });
    this.after(this.perk.feverMs, () => {
      this.set({ fever: false, feverUntil: 0, feverCharge: 0 });
      this.emit({ type: "fever", on: false });
    });
  }

  private watchCombo(until: number) {
    const expire = () => {
      if (this.hud.comboUntil !== until || this.hud.phase !== "play") return;
      // 연쇄가 아직 이어지는 중이면 콤보를 끊지 않는다
      const chaining = this.grid.flat().some((tile) => !tile || !/idle|swap/.test(tile.state));
      if (chaining) this.after(90, expire);
      else this.set({ combo: 0, comboUntil: 0, feverCharge: 0 });
    };
    this.after(until - this.time(), expire);
  }

  private checkMission() {
    const { feverCount, maxCombo, missionDone, score } = this.hud;
    const value = missionProgress(this.mission, this.stats, feverCount, maxCombo);
    if (value !== this.hud.missionValue) this.set({ missionValue: value });
    if (missionDone || value < this.mission.goal) return;
    const missionBonus = Math.max(this.mission.bonus, Math.round(score / 1000) * 100);
    this.stats = { ...this.stats, missionBonus };
    this.set({ missionDone: true, missionBonus, score: score + missionBonus });
    this.emit({ type: "mission" });
  }

  // ---- 낙하 ----

  private removeCleared(ids: Set<number>, depth: number, created: Blast["created"]) {
    for (const tile of this.grid.flat()) {
      if (!tile || !ids.has(tile.id)) continue;
      this.grid[tile.r][tile.c] = null;
      this.columnDepth[tile.c] = depth;
      this.boardDirty = true;
    }
    for (const spot of created) {
      const tile = this.grid[spot.r][spot.c];
      if (tile?.state === "morph") tile.state = "idle";
    }
    this.countClaws();
  }

  /** 지금 화면에 보이는 줄 위치(소수). */
  private rowNow(tile: Tile, now: number) {
    if (tile.state !== "fall") return tile.r;
    const t = Math.max(0, now - tile.start) / FALL_MS;
    return Math.min(tile.r, tile.fromR + t * t);
  }

  private gravity() {
    const now = this.time();
    let farthest = 0;
    for (let c = 0; c < COLS; c++) {
      let hole = -1;
      let order = 0;
      let top = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        const tile = this.grid[r][c];
        if (!tile) {
          if (hole < 0) hole = r;
          continue;
        }
        if (tile.state !== "idle" && tile.state !== "fall") {
          // 터지거나 자리를 바꾸는 중인 칸은 받침이 된다. 그 아래 빈칸은 끝난 뒤에 메운다
          hole = -1;
          continue;
        }
        top = Math.min(top, this.rowNow(tile, now));
        if (hole < 0) continue;
        this.grid[r][c] = null;
        this.drop(tile, hole, now, order++);
        farthest = Math.max(farthest, hole - tile.r);
        hole--;
      }
      for (let r = hole; r >= 0; r--) {
        const cell = makeCell(this.options.random, this.options.animals);
        const above = top - 1 - (hole - r);
        this.drop(
          {
            ...cell,
            r: above,
            c,
            fromR: above,
            fromC: c,
            state: "idle",
            start: now,
            ms: 0,
            popDelay: 0,
            chain: 0,
          },
          r,
          now,
          order++,
        );
        farthest = Math.max(farthest, r - above);
      }
    }
    if (farthest) this.emit({ type: "land", rows: farthest });
  }

  private drop(tile: Tile, row: number, now: number, order: number) {
    const falling = tile.state === "fall";
    const fromR = falling ? tile.fromR : tile.r;
    const start = falling ? tile.start : now + order * 9;
    const ms = FALL_MS * Math.sqrt(row - fromR);
    this.put({
      ...tile,
      r: row,
      fromR,
      fromC: tile.c,
      start,
      ms,
      state: "fall",
      chain: this.columnDepth[tile.c],
    });
    // 비슷한 때에 내려앉는 칸은 묶어서 한 번만 판정한다
    const landAt = Math.ceil((start + ms) / 24) * 24;
    if (this.landings.has(landAt)) return;
    this.landings.add(landAt);
    this.after(landAt - now, () => {
      this.landings.delete(landAt);
      this.land();
    });
  }

  private land() {
    const now = this.time() + 1;
    let landed = false;
    for (const tile of this.grid.flat()) {
      if (tile?.state !== "fall" || tile.start + tile.ms > now) continue;
      tile.state = "idle";
      landed = true;
    }
    if (landed) this.settle();
  }

  // ---- 특수 블록·보조 ----

  private countClaws() {
    const claws = this.grid.flat().filter((tile) => tile?.special === "claw").length;
    if (claws !== this.hud.claws) this.set({ claws });
  }

  private plant(special: Special) {
    const picks = this.grid
      .flat()
      .filter((tile): tile is Tile => tile?.special === "none" && tile.state === "idle");
    if (!picks.length) return false;
    const pick = picks[Math.floor(this.options.random() * picks.length)];
    this.put({ ...pick, special });
    this.emit({ type: "spawn", at: [pick.r, pick.c], special });
    this.countClaws();
    return true;
  }

  private chargeClaw(cells: number, createdSpecials: number) {
    const bonus = createdSpecials > 0 ? CLAW_GAUGE_SPECIAL_BONUS : 0;
    const gain = (cells * CLAW_GAUGE_PER_CELL + bonus) * this.perk.clawCharge;
    const gauge = this.hud.clawGauge + Math.round(gain);
    if (this.hud.claws >= MAX_CLAWS) {
      this.set({ clawGauge: Math.min(gauge, 86) });
      return;
    }
    if (gauge < 100) {
      this.set({ clawGauge: gauge });
      return;
    }
    if (!this.plant("claw")) {
      this.set({ clawGauge: 86 });
      return;
    }
    this.stats = {
      ...this.stats,
      specialCreates: this.stats.specialCreates + 1,
    };
    this.set({ clawGauge: Math.min(35, gauge - 100) });
  }

  private dropBonus(combo: number, createdSpecials: number) {
    const { random } = this.options;
    const luck = this.perk.coinLuck;
    const have = (special: Special) =>
      this.grid.flat().filter((tile) => tile?.special === special).length;
    if (this.timeDrops < 2 && combo >= 4 && have("time") === 0 && random() < 0.22) {
      if (this.plant("time")) this.timeDrops++;
      return;
    }
    if (
      have("coin") < 3 &&
      ((createdSpecials > 0 && random() < 0.34 * luck) || (combo >= 3 && random() < 0.16 * luck))
    )
      this.plant("coin");
  }

  /** 특수 블록과 콤보는 그대로 두고 자리만 바꾼다. */
  private reshuffle(auto: boolean) {
    this.shuffleRequested = false;
    this.clearHint();
    const { random } = this.options;
    const start = this.time();
    let tiles = this.grid.flat() as Tile[];
    const layout = (): Grid =>
      Array.from({ length: ROWS }, (_, r) => tiles.slice(r * COLS, r * COLS + COLS));
    const playable = () =>
      !findMatches(layout()).flat().some(Boolean) && findBestMove(layout()) !== null;
    for (let attempt = 0; attempt < 60; attempt++) {
      for (let i = tiles.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      }
      if (playable()) break;
    }
    if (!playable()) {
      const fresh = createBoard(random, this.options.animals).flat();
      tiles = tiles.map((tile, i) => ({ ...tile, animal: fresh[i].animal }));
    }
    tiles.forEach((tile, i) =>
      this.put({
        ...tile,
        fromR: tile.r,
        fromC: tile.c,
        r: Math.floor(i / COLS),
        c: i % COLS,
        state: "swap",
        start,
        ms: 320,
      }),
    );
    if (this.hud.combo > 0) {
      const comboUntil = this.hud.comboUntil + 500;
      this.set({ comboUntil });
      this.watchCombo(comboUntil);
    }
    this.emit({ type: "shuffle", auto });
    this.after(330, () => {
      for (const tile of this.grid.flat()) if (tile?.state === "swap") tile.state = "idle";
      this.settle();
    });
  }

  // ---- 힌트 ----

  private clearHint() {
    this.hintToken++;
    if (this.hud.hint) this.set({ hint: null });
  }

  private armHint(delay: number) {
    const token = ++this.hintToken;
    this.after(delay, () => {
      if (token === this.hintToken && this.hud.phase === "play" && this.isIdle()) this.showHint();
    });
  }

  private showHint() {
    const move = this.fusePair() ?? findBestMove(this.view(true));
    const tile = move ? null : this.tappable();
    if (move) this.set({ hint: { from: move.from, to: move.to } });
    else if (tile) this.set({ hint: { from: [tile.r, tile.c], to: [tile.r, tile.c] } });
    return Boolean(move || tile);
  }

  /** 맞붙어 있어서 바로 합칠 수 있는 특수 블록 둘. 어떤 매치보다 크게 터진다. */
  private fusePair(): { from: Pos; to: Pos } | null {
    const ready = (r: number, c: number) => {
      const tile = this.tileAt(r, c);
      return tile?.state === "idle" && POWERS.has(tile.special);
    };
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (!ready(r, c)) continue;
        if (ready(r, c + 1)) return { from: [r, c], to: [r, c + 1] };
        if (ready(r + 1, c)) return { from: [r, c], to: [r + 1, c] };
      }
    return null;
  }

  private tappable() {
    return this.grid
      .flat()
      .find((tile) => tile?.state === "idle" && /claw|rainbow/.test(tile.special));
  }
}
