import type { Animal } from "./engine";
import { pref, watchPrefs } from "./prefs";

/**
 * 음원 파일 없이 Web Audio로 만드는 효과음. 콤보가 오를수록 음이 올라간다.
 * 효과음과 음악은 줄이 따로 있고, 큰 효과가 나면 음악만 잠깐 작아진다.
 *
 *   효과음 ───────────────┐
 *   음악 → 잠깐 줄이기 → 켜고 끄기 ┴→ 전체 음량 → 넘침 막기 → 스피커
 */
export interface Mixer {
  context: AudioContext;
  effects: GainNode;
  music: GainNode;
  duck: GainNode;
  noise: AudioBuffer;
}

const MASTER = 0.95;
const MUSIC = 0.8;
const SCALE = [0, 2, 4, 7, 9];

let mixer: Mixer | null = null;
let master: GainNode | null = null;

watchPrefs((key) => {
  if (!mixer || !master) return;
  const now = mixer.context.currentTime;
  if (key === "sound") master.gain.setTargetAtTime(pref("sound") ? MASTER : 0, now, 0.02);
  if (key === "music") mixer.music.gain.setTargetAtTime(pref("music") ? MUSIC : 0, now, 0.05);
});

/** 작은 소리는 그대로 두고, 겹쳐서 커진 순간만 둥글게 눌러 찢어지지 않게 한다. */
function softCeiling() {
  const knee = 0.5;
  const room = 0.3;
  return Float32Array.from({ length: 1025 }, (_, i) => {
    const x = i / 512 - 1;
    const over = Math.abs(x) - knee;
    return over <= 0 ? x : Math.sign(x) * (knee + room * Math.tanh(over / room));
  });
}

/** 브라우저가 소리를 허용하도록 버튼을 누른 순간에 한 번 불러 준다. */
export function unlockSound() {
  if (!pref("sound")) return;
  if (!mixer) {
    const Audio =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    const context = new Audio();
    const guard = context.createDynamicsCompressor();
    guard.threshold.value = -9;
    guard.ratio.value = 12;
    guard.attack.value = 0.002;
    guard.release.value = 0.12;
    const ceiling = context.createWaveShaper();
    ceiling.curve = softCeiling();
    ceiling.oversample = "2x";
    const out = context.createGain();
    out.gain.value = MASTER;
    out.connect(guard).connect(ceiling).connect(context.destination);
    const effects = context.createGain();
    effects.connect(out);
    const music = context.createGain();
    music.gain.value = pref("music") ? MUSIC : 0;
    const duck = context.createGain();
    duck.connect(music).connect(out);
    const noise = context.createBuffer(1, context.sampleRate * 0.4, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    master = out;
    mixer = { context, effects, music, duck, noise };
  }
  if (mixer.context.state === "suspended") void mixer.context.resume();
}

/** 소리를 쓸 수 있을 때만 돌려준다. */
export const getMixer = () => (pref("sound") ? mixer : null);

/** 큰 효과가 들리게 음악을 잠깐 줄인다. */
function duck(depth: number, hold: number) {
  if (!mixer) return;
  const { gain } = mixer.duck;
  const now = mixer.context.currentTime;
  gain.cancelScheduledValues(now);
  gain.setTargetAtTime(depth, now, 0.012);
  gain.setTargetAtTime(1, now + hold, 0.16);
}

interface Voice {
  wait?: number;
  gain?: number;
  type?: OscillatorType;
  /** 왼쪽 -1, 오른쪽 1 */
  pan?: number;
}

function output({ context, effects }: Mixer, pan: number) {
  if (!pan) return effects;
  const side = context.createStereoPanner();
  side.pan.value = pan;
  side.connect(effects);
  return side;
}

function tone(
  from: number,
  to: number,
  length: number,
  { wait = 0, gain = 0.5, type = "sine", pan = 0 }: Voice = {},
) {
  const mix = getMixer();
  if (!mix) return;
  const { context } = mix;
  const at = context.currentTime + wait;
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(output(mix, pan));
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function puff(length: number, cutoff: number, gain: number, { wait = 0, pan = 0 }: Voice = {}) {
  const mix = getMixer();
  if (!mix) return;
  const { context } = mix;
  const at = context.currentTime + wait;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();
  source.buffer = mix.noise;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, at);
  filter.frequency.exponentialRampToValueAtTime(120, at + length);
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(env).connect(output(mix, pan));
  source.start(at);
  source.stop(at + length);
}

/** 사장조 다섯 음. 배경 음악과 같은 조라서 어느 순간에 울려도 어울린다. */
export const note = (step: number, root = 392) => {
  const s = Math.max(0, step);
  return root * 2 ** ((SCALE[s % 5] + 12 * Math.floor(s / 5)) / 12);
};

/** 같은 소리가 기계처럼 되풀이되지 않게 조금씩 흔든다. */
const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/** 인형을 눌렀을 때 나는 삑 소리의 높이. 몸집이 클수록 낮다. */
const SQUEAK: Record<Animal, number> = {
  bear: 560,
  panda: 620,
  puppy: 720,
  cat: 830,
  rabbit: 940,
  chick: 1120,
};

export const sfx = {
  /** 메뉴와 단추를 누른 소리 */
  press: () => tone(520 * vary(0.03), 390, 0.05, { gain: 0.14, type: "triangle" }),
  swap: () => tone(420 * vary(0.05), 620 * vary(0.05), 0.06, { gain: 0.16 }),
  miss: () => tone(240, 150, 0.13, { gain: 0.3, type: "triangle" }),
  pop(combo: number, power: number, animal: Animal, pan: number) {
    const pitch = note(Math.min(combo - 1, 14));
    const gain = 0.46 * vary(0.12);
    tone(pitch, pitch * 1.5, 0.11, { gain, type: "triangle", pan });
    tone(pitch * 2, pitch * 2.02, 0.16, { gain: 0.15, wait: 0.03, pan });
    // 말랑한 인형이 눌렸다 펴지는 삑 소리
    const squeak = SQUEAK[animal] * vary(0.06);
    tone(squeak, squeak * 1.7, 0.07, { gain: 0.1, wait: 0.02, pan });
    tone(squeak * 1.7, squeak * 1.15, 0.08, { gain: 0.08, wait: 0.085, pan });
    if (power > 0) {
      puff(0.32, 1800 * vary(0.15), 0.5, { pan: pan * 0.5 });
      tone(150 * vary(0.06), 48, 0.28, { gain: 0.7 });
      duck(0.45, 0.16);
    }
  },
  /** 집게가 줄을 타고 내려왔다가 물고 올라간다 */
  claw(pan: number, wait: number) {
    tone(230, 120, 0.17, { gain: 0.16, type: "sawtooth", pan, wait });
    puff(0.06, 5200, 0.26, { pan, wait: wait + 0.15 });
    tone(1760, 1720, 0.09, { gain: 0.12, type: "triangle", pan, wait: wait + 0.15 });
    tone(130, 290, 0.3, { gain: 0.11, type: "sawtooth", pan, wait: wait + 0.24 });
  },
  /** 특수 블록 둘이 하나로 뭉치기 직전 */
  fuse() {
    tone(180, 760, 0.14, { gain: 0.34, type: "triangle" });
    tone(90, 380, 0.14, { gain: 0.3 });
    duck(0.25, 0.4);
  },
  smash() {
    puff(0.18, 2600, 0.7);
    tone(210, 60, 0.2, { gain: 0.8, type: "triangle" });
    duck(0.5, 0.14);
  },
  special: () =>
    [0, 2, 4].forEach((s, i) =>
      tone(note(s + 5), note(s + 5), 0.14, { wait: i * 0.05, gain: 0.24 }),
    ),
  fever() {
    [0, 1, 2, 3, 5].forEach((s, i) =>
      tone(note(s + 3), note(s + 3) * 1.01, 0.2, { wait: i * 0.06, gain: 0.34, type: "triangle" }),
    );
    duck(0.35, 0.35);
  },
  land: () => puff(0.05, 700 * vary(0.2), 0.1),
  count: () => tone(523, 523, 0.12, { gain: 0.34, type: "triangle" }),
  go: () => tone(784, 1046, 0.22, { gain: 0.42, type: "triangle" }),
  warn: () => tone(988, 940, 0.07, { gain: 0.26, type: "square" }),
  end: () =>
    [4, 2, 0].forEach((s, i) => tone(note(s), note(s), 0.24, { wait: i * 0.12, gain: 0.34 })),
  reward: () =>
    [2, 5].forEach((s, i) =>
      tone(note(s + 5), note(s + 5), 0.16, { wait: i * 0.07, gain: 0.3, type: "triangle" }),
    ),
  record() {
    [0, 2, 3, 5, 7].forEach((s, i) =>
      tone(note(s + 2), note(s + 2), 0.26, { wait: i * 0.09, gain: 0.34, type: "triangle" }),
    );
    duck(0.4, 0.5);
  },
};
