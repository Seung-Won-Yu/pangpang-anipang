import type { Rush } from "./rush";
import { getMixer, note, type Mixer } from "./sound";

/**
 * 판이 도는 동안 흐르는 음악. 문방구 앞 기계처럼 작은 실로폰과 통통 튀는 저음이다.
 * 흐름에 따라 악기가 늘고(콤보 → 피버), 마지막 10초에는 빨라진다.
 * 악기는 박자에 맞춰 바뀌므로 갑자기 끊기지 않는다.
 */
const BPM = 126;
const HURRY_BPM = 146;
/** 예약하는 간격과 미리 예약해 두는 시간(초) */
const TICK_MS = 40;
const AHEAD = 0.14;

/** 여덟 마디 화음의 뿌리음(사장조): 솔 미 도 레 솔 시 도 레 */
const ROOTS = [98, 82.41, 65.41, 73.42, 98, 123.47, 65.41, 73.42];
/** 화음마다 쓰는 세 음. note()의 단계로 적는다 */
const CHORDS = [
  [0, 2, 3],
  [2, 3, 4],
  [0, 2, 4],
  [1, 3, 4],
  [0, 2, 3],
  [1, 2, 3],
  [0, 2, 4],
  [1, 3, 4],
];
/** 두 마디짜리 가락 네 줄. 8분음표마다 한 칸, -1은 쉼 */
const TUNE = [
  [5, -1, 7, 8, -1, 7, 5, -1, 4, -1, 5, 7, -1, 5, 4, -1],
  [5, -1, 5, 7, -1, 9, 7, -1, 6, -1, 8, 6, -1, 4, 6, -1],
  [5, -1, 7, 8, -1, 10, 8, -1, 9, -1, 8, 7, -1, 6, 7, -1],
  [10, -1, 9, 7, -1, 5, 7, -1, 8, -1, 6, 4, -1, 6, -1, -1],
];

type Mood = 0 | 1 | 2;

function pluck({ context, duck }: Mixer, pitch: number, at: number, gain: number, length: number) {
  const env = context.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  env.connect(duck);
  // 실로폰: 기본음 위에 빨리 사라지는 네 배음
  for (const [rate, level] of [
    [1, 1],
    [4, 0.22],
  ]) {
    const osc = context.createOscillator();
    const part = context.createGain();
    osc.frequency.value = pitch * rate;
    part.gain.setValueAtTime(level, at);
    part.gain.exponentialRampToValueAtTime(0.0001, at + (rate > 1 ? 0.06 : length));
    osc.connect(part).connect(env);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
}

function bass({ context, duck }: Mixer, pitch: number, at: number, gain: number) {
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(pitch * 2, at);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
  osc.connect(env).connect(duck);
  osc.start(at);
  osc.stop(at + 0.26);
}

function kick({ context, duck }: Mixer, at: number, gain: number) {
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.frequency.setValueAtTime(140, at);
  osc.frequency.exponentialRampToValueAtTime(46, at + 0.11);
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
  osc.connect(env).connect(duck);
  osc.start(at);
  osc.stop(at + 0.16);
}

function hiss({ context, duck, noise }: Mixer, at: number, gain: number, length: number) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();
  source.buffer = noise;
  filter.type = "highpass";
  filter.frequency.value = length > 0.06 ? 1600 : 6500;
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(env).connect(duck);
  source.start(at);
  source.stop(at + length);
}

/** 8분음표 한 칸에 울릴 악기를 예약한다. */
function play(mix: Mixer, step: number, at: number, mood: Mood, hurry: boolean) {
  const bar = Math.floor(step / 8) % 8;
  const beat = step % 8;
  const chord = CHORDS[bar];

  if (beat === 0 || beat === 3 || beat === 6) bass(mix, ROOTS[bar], at, beat ? 0.34 : 0.46);
  if (beat % 4 === 0) kick(mix, at, 0.5);
  if (beat % 2 === 1) pluck(mix, note(chord[(beat >> 1) % 3]), at, 0.1, 0.16);

  const line = TUNE[Math.floor(step / 16) % 4][step % 16];
  if (line >= 0) pluck(mix, note(line), at, mood ? 0.25 : 0.18, 0.3);

  if (mood >= 1 || hurry) {
    hiss(mix, at, beat % 2 ? 0.1 : 0.05, 0.035);
    if (beat === 4) hiss(mix, at, 0.16, 0.09);
  }
  if (mood === 2) {
    if (beat === 2 || beat === 6) kick(mix, at, 0.42);
    pluck(mix, note(chord[beat % 3] + 10), at, 0.07, 0.12);
    if (line >= 0) pluck(mix, note(line + 5), at, 0.09, 0.2);
  }
}

/** 판에 음악을 붙인다. 멈추거나 시간이 끝나면 조용해지고, 돌아오면 이어서 울린다. */
export function playMusic(rush: Rush) {
  let step = 0;
  let next = 0;
  let mood: Mood = 0;

  const timer = window.setInterval(() => {
    const mix = getMixer();
    const { hud } = rush;
    if (!mix || hud.paused || hud.phase !== "play") {
      next = 0;
      return;
    }
    const now = mix.context.currentTime;
    // 처음이거나 오래 쉬었으면 지금부터 다시 센다
    if (next < now) next = now + 0.04;
    while (next < now + AHEAD) {
      const hurry = hud.timeLeft <= 10;
      // 신나질 때는 바로, 가라앉을 때는 마디가 바뀔 때 따라간다
      const feel: Mood = hud.fever ? 2 : hud.combo >= 3 ? 1 : 0;
      if (feel > mood || step % 8 === 0) mood = feel;
      play(mix, step, next, mood, hurry);
      next += 30 / (hurry ? HURRY_BPM : BPM);
      step++;
    }
  }, TICK_MS);
  return () => window.clearInterval(timer);
}
