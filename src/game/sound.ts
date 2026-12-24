/** 음원 파일 없이 Web Audio로 만드는 효과음. 콤보가 오를수록 음이 올라간다. */
const SOUND_KEY = "anipang-sound-v1";
const SCALE = [0, 2, 4, 7, 9];

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = readEnabled();

function readEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

export const isSoundOn = () => enabled;

export function setSound(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch {
    // 저장이 막힌 환경에서는 이번 접속에만 적용된다
  }
}

/** 브라우저가 소리를 허용하도록 버튼을 누른 순간에 한 번 불러 준다. */
export function unlockSound() {
  if (!enabled) return;
  if (!context) {
    const Audio =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    const squash = context.createDynamicsCompressor();
    master = context.createGain();
    master.gain.value = 0.32;
    master.connect(squash).connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 0.4, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume();
}

function tone(
  from: number,
  to: number,
  length: number,
  { wait = 0, gain = 0.5, type = "sine" as OscillatorType } = {},
) {
  if (!enabled || !context || !master) return;
  const at = context.currentTime + wait;
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(master);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function puff(length: number, cutoff: number, gain: number, wait = 0) {
  if (!enabled || !context || !master || !noise) return;
  const at = context.currentTime + wait;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();
  source.buffer = noise;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, at);
  filter.frequency.exponentialRampToValueAtTime(120, at + length);
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(env).connect(master);
  source.start(at);
  source.stop(at + length);
}

const note = (step: number, root = 392) => {
  const s = Math.max(0, step);
  return root * 2 ** ((SCALE[s % 5] + 12 * Math.floor(s / 5)) / 12);
};

export const sfx = {
  swap: () => tone(420, 620, 0.06, { gain: 0.16 }),
  miss: () => tone(240, 150, 0.13, { gain: 0.3, type: "triangle" }),
  pop(combo: number, power: number) {
    const pitch = note(Math.min(combo - 1, 14));
    tone(pitch, pitch * 1.5, 0.11, { gain: 0.5, type: "triangle" });
    tone(pitch * 2, pitch * 2.02, 0.16, { gain: 0.16, wait: 0.03 });
    if (power > 0) {
      puff(0.32, 1800, 0.5);
      tone(150, 48, 0.28, { gain: 0.7 });
    }
  },
  smash() {
    puff(0.18, 2600, 0.7);
    tone(210, 60, 0.2, { gain: 0.8, type: "triangle" });
  },
  special: () =>
    [0, 2, 4].forEach((s, i) =>
      tone(note(s + 5), note(s + 5), 0.14, { wait: i * 0.05, gain: 0.24 }),
    ),
  fever: () =>
    [0, 1, 2, 3, 5].forEach((s, i) =>
      tone(note(s + 3), note(s + 3) * 1.01, 0.2, { wait: i * 0.06, gain: 0.34, type: "triangle" }),
    ),
  land: () => puff(0.05, 700, 0.1),
  count: () => tone(523, 523, 0.12, { gain: 0.34, type: "triangle" }),
  go: () => tone(784, 1046, 0.22, { gain: 0.42, type: "triangle" }),
  warn: () => tone(988, 940, 0.07, { gain: 0.26, type: "square" }),
  end: () =>
    [4, 2, 0].forEach((s, i) => tone(note(s), note(s), 0.24, { wait: i * 0.12, gain: 0.34 })),
  reward: () =>
    [2, 5].forEach((s, i) =>
      tone(note(s + 5), note(s + 5), 0.16, { wait: i * 0.07, gain: 0.3, type: "triangle" }),
    ),
  record: () =>
    [0, 2, 3, 5, 7].forEach((s, i) =>
      tone(note(s + 2), note(s + 2), 0.26, { wait: i * 0.09, gain: 0.34, type: "triangle" }),
    ),
};
