import type { Animal } from "./engine";
import { COLS } from "./engine";
import type { PopCell } from "./rush";

export const ANIMAL_COLOR: Record<Animal, [string, string]> = {
  puppy: ["#4b9bee", "#a8dcff"],
  cat: ["#8a63e8", "#cdb6ff"],
  rabbit: ["#f25f98", "#ffc0d8"],
  bear: ["#f5b125", "#ffe39a"],
  panda: ["#2fb673", "#a4ecc4"],
  chick: ["#f0603e", "#ffbda8"],
};

interface Bit {
  kind: "dot" | "ring" | "text";
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  born: number;
  life: number;
  color: string;
  art?: HTMLCanvasElement;
}

/** 보드 위 입자와 점수 글자를 캔버스 하나에 그린다. 그릴 것이 없으면 멈춰 있다. */
export class Burst {
  private bits: Bit[] = [];
  private frame = 0;
  private last = 0;
  private cell = 40;
  private bleed = 0;
  private ratio = 1;
  private g: CanvasRenderingContext2D;
  private calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private canvas: HTMLCanvasElement,
    private board: HTMLElement,
  ) {
    this.g = canvas.getContext("2d")!;
    this.fit();
  }

  fit() {
    const width = this.board.clientWidth;
    this.ratio = Math.min(3, window.devicePixelRatio || 1);
    this.cell = width / COLS;
    this.bleed = (this.canvas.clientWidth - width) / 2;
    const side = Math.round(this.canvas.clientWidth * this.ratio);
    if (this.canvas.width !== side) this.canvas.width = this.canvas.height = side;
  }

  pop(cells: PopCell[], strong: boolean) {
    if (this.calm) return;
    const now = performance.now();
    const each = cells.length > 24 ? 3 : cells.length > 12 ? 4 : 6;
    for (const cell of cells) {
      const [x, y] = this.at(cell.r, cell.c);
      const [deep, light] = ANIMAL_COLOR[cell.animal];
      const born = now + cell.delay + 40;
      this.bits.push({
        kind: "ring",
        x,
        y,
        vx: 0,
        vy: 0,
        size: this.cell * (cell.special === "none" ? 0.52 : 0.95),
        born,
        life: 300,
        color: cell.special === "none" ? light : "#ffffff",
      });
      for (let i = 0; i < each; i++) {
        const angle = (i / each) * Math.PI * 2 + Math.random() * 0.9;
        const speed = this.cell * (strong ? 7.5 : 5.2) * (0.55 + Math.random() * 0.6);
        this.bits.push({
          kind: "dot",
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - this.cell * 2.2,
          size: this.cell * (0.05 + Math.random() * 0.075),
          born,
          life: 420 + Math.random() * 200,
          color: i % 3 ? deep : light,
        });
      }
    }
    this.wake();
  }

  text(r: number, c: number, text: string, color: string, scale = 1, wait = 0) {
    const [x, y] = this.at(r, c);
    const size = Math.max(16, this.cell * 0.46 * scale);
    // 글자가 보드 밖으로 잘리지 않게 안쪽으로 당긴다
    const half = text.length * size * 0.3;
    const left = this.bleed + half;
    const right = this.bleed + this.cell * COLS - half;
    this.bits.push({
      kind: "text",
      x: Math.min(Math.max(x, left), Math.max(left, right)),
      y: Math.max(y, this.bleed + size),
      vx: 0,
      vy: -this.cell * 0.85,
      size,
      born: performance.now() + wait,
      life: 820,
      color,
      art: this.letter(text, size, color),
    });
    this.wake();
  }

  /** 테두리 글자는 그리는 값이 비싸서 한 번만 그려 두고, 움직일 때는 그 그림을 옮긴다. */
  private letter(text: string, size: number, color: string) {
    const art = document.createElement("canvas");
    const g = art.getContext("2d")!;
    const px = size * this.ratio;
    const font = `${px}px Jua, system-ui, sans-serif`;
    g.font = font;
    art.width = Math.ceil(g.measureText(text).width + px * 0.3);
    art.height = Math.ceil(px * 1.4);
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = px * 0.22;
    g.strokeStyle = "#ffffff";
    g.strokeText(text, art.width / 2, art.height / 2);
    g.fillStyle = color;
    g.fillText(text, art.width / 2, art.height / 2);
    return art;
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.bits = [];
  }

  private at(r: number, c: number): [number, number] {
    return [this.bleed + (c + 0.5) * this.cell, this.bleed + (r + 0.5) * this.cell];
  }

  private wake() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    const { g } = this;
    const dt = Math.min(0.04, Math.max(0, now - this.last) / 1000);
    this.last = now;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.bits = this.bits.filter((bit) => now - bit.born < bit.life);
    for (const bit of this.bits) {
      const age = (now - bit.born) / bit.life;
      if (age < 0) continue;
      if (bit.kind === "ring") {
        const grow = 1 - (1 - age) ** 3;
        g.globalAlpha = (1 - age) * 0.9;
        g.strokeStyle = bit.color;
        g.lineWidth = this.cell * 0.12 * (1 - age);
        g.beginPath();
        g.arc(bit.x, bit.y, bit.size * (0.4 + 0.6 * grow), 0, Math.PI * 2);
        g.stroke();
      } else if (bit.kind === "dot") {
        bit.vy += this.cell * 26 * dt;
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        g.globalAlpha = age < 0.6 ? 1 : (1 - age) / 0.4;
        g.fillStyle = bit.color;
        g.beginPath();
        g.arc(bit.x, bit.y, bit.size * (1 - age * 0.5), 0, Math.PI * 2);
        g.fill();
      } else {
        const swell =
          age < 0.12 ? 0.6 + (age / 0.12) * 0.55 : Math.max(1, 1.15 - (age - 0.12) * 1.5);
        const rise = bit.vy * (1 - (1 - age) ** 2) * (this.calm ? 0.3 : 1);
        const wide = (bit.art!.width / this.ratio) * swell;
        const high = (bit.art!.height / this.ratio) * swell;
        g.globalAlpha = age < 0.7 ? 1 : (1 - age) / 0.3;
        g.drawImage(bit.art!, bit.x - wide / 2, bit.y + rise - high / 2, wide, high);
      }
    }
    g.globalAlpha = 1;
    if (this.bits.length) this.frame = requestAnimationFrame(this.draw);
    else {
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.frame = 0;
    }
  };
}
