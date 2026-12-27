import type { Api, LeaderboardEntry, LeaderboardScope } from "@shared/api";
import { getTodayKey, getWeekKey } from "@shared/calendar";
import { normalizeProfile, sanitizeNickname, type PlayerProfile } from "@shared/player";
import { readRecords, refresh, type Player, type PlayerRecords } from "@shared/records";
import { levelFromXp } from "@shared/runs";

/*
 * 이 기기에 두는 기록. 열쇠 이름은 예전에 하던 사람의 기록과 이어지므로 바꾸지 않는다.
 */
const PROFILE = "ani-pang-player-profile";
const UID = "ani-pang-player-uid";
const NAME = "anipang-player-name";
const GUIDE_SEEN = "anipang-onboarding-seen";
const SCORES = "ani-pang-leaderboard";
/** 최고 기록을 세운 판의 초별 점수. 예전 기록에는 없으며, 없으면 비교 표시만 생략된다 */
const PACE = "anipang-best-pace-v1";
/** 서버에 보내지 못한 끝난 판 */
const UNSENT = "anipang-unsent-run-v1";
/** 프로필이 생기기 전의 기록. 처음 한 번 프로필로 옮긴다 */
const OLD_BEST = "anipang-best";
const OLD_PROGRESS = "anipang-progress-v1";
/** 뒤에 사람마다 다른 이름표가 붙는 기록 */
const PARTS: Record<keyof PlayerRecords, string> = {
  checkin: "ani-pang-checkin",
  weekly: "ani-pang-weekly-mission",
  stages: "ani-pang-stage-progress",
  misses: "ani-pang-stage-misses",
  pass: "ani-pang-season-pass",
  dolls: "ani-pang-dolls",
  recent: "ani-pang-recent-scores",
};
const partKeys = Object.entries(PARTS) as [keyof PlayerRecords, string][];

/** 저장이 막힌 브라우저에서는 읽는 것만으로도 오류가 난다. 그때는 기록이 없는 것으로 본다. */
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(read(key) ?? "null");
  } catch {
    return null;
  }
}

const readObject = <T>(key: string) => {
  const value = readJson(key);
  return (value && typeof value === "object" ? value : null) as Partial<T> | null;
};

/** 모두 쓰거나 하나도 쓰지 않는다. 별만 늘고 '받음'이 빠지는 일을 막는다. */
function write(entries: [key: string, value: string][]) {
  const undo: [string, string | null][] = [];
  try {
    for (const [key, value] of entries) {
      const before = localStorage.getItem(key);
      if (before === value) continue;
      localStorage.setItem(key, value);
      undo.push([key, before]);
    }
    return true;
  } catch {
    for (const [key, before] of undo) {
      try {
        if (before === null) localStorage.removeItem(key);
        else localStorage.setItem(key, before);
      } catch {
        // 되돌리지도 못하면 남은 값으로 이어 간다
      }
    }
    return false;
  }
}

export const createId = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** 프로필에 아직 진행이 없으면 예전 기록에서 가져온다. */
function withOldProgress(saved: Partial<PlayerProfile>): Partial<PlayerProfile> {
  const bestScore = Math.max(Number(saved.bestScore) || 0, Number(read(OLD_BEST)) || 0);
  const started =
    saved.xp || saved.stars || saved.streak || saved.totalPlays || saved.completedDailyKeys?.length;
  if (started) return { ...saved, bestScore };
  const old = readObject<PlayerProfile>(OLD_PROGRESS);
  if (!old) return { ...saved, bestScore };
  const { xp = 0, stars, streak, lastDailyKey, completedDailyKeys } = old;
  return {
    ...saved,
    bestScore,
    xp,
    level: levelFromXp(Number(xp) || 0),
    stars,
    streak,
    lastDailyKey,
    completedDailyKeys,
  };
}

/** 기기에 저장된 기록을 읽는다. 없으면 처음 상태를 만든다. 저장은 부른 쪽이 한다. */
export function loadPlayer(now = Date.now()) {
  const uid = read(UID) || `local-${createId()}`;
  const saved = readObject<PlayerProfile>(PROFILE);
  const broken = !saved && read(PROFILE);
  // 깨진 기록은 덮어쓰기 전에 따로 남긴다
  if (broken) write([[`${PROFILE}-broken`, broken]]);
  const profile = normalizeProfile(
    uid,
    withOldProgress(saved ?? {}),
    read(NAME) ?? "",
    "local",
    now,
  );
  const raw = Object.fromEntries(partKeys.map(([part, key]) => [part, readJson(`${key}:${uid}`)]));
  return refresh({ profile, records: readRecords(raw, profile, now) }, now);
}

/** 기록을 저장하고, 저장했는지 알려 준다. */
export function savePlayer({ profile, records }: Player) {
  return write([
    [UID, profile.uid],
    [NAME, profile.nickname],
    ...partKeys.map(([part, key]): [string, string] => [
      `${key}:${profile.uid}`,
      JSON.stringify(records[part]),
    ]),
    [PROFILE, JSON.stringify(profile)],
  ]);
}

/** 다른 탭에서 기록이 바뀌면 알려 준다. 오래된 기록으로 덮어쓰지 않게 하려는 것이다. */
export function watchPlayer(run: (player: Player) => void) {
  let timer = 0;
  const changed = ({ key }: StorageEvent) => {
    const ours = key === PROFILE || partKeys.some(([, part]) => key?.startsWith(`${part}:`));
    if (!ours) return;
    // 한 번 저장하면 열쇠마다 하나씩 오므로 모아서 한 번만 읽는다
    window.clearTimeout(timer);
    timer = window.setTimeout(() => run(loadPlayer().player), 30);
  };
  window.addEventListener("storage", changed);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("storage", changed);
  };
}

/** 이 기기에서 기록을 모두 지운다. 이름과 소리 설정, 안내를 봤다는 표시는 남긴다. */
export function removePlayer({ profile }: Player) {
  const mine = Object.keys(localStorage).filter((key) => key.endsWith(`:${profile.uid}`));
  const old = ["ani-pang-match-sessions", "ani-pang-versus-sessions", "ani-pang-guilds"];
  for (const key of [
    PROFILE,
    `${PROFILE}-broken`,
    UID,
    SCORES,
    PACE,
    OLD_BEST,
    OLD_PROGRESS,
    ...old,
    ...mine,
  ])
    localStorage.removeItem(key);
}

export const exportPlayer = ({ profile, records }: Player) => ({
  exportedAt: new Date().toISOString(),
  uid: profile.uid,
  profile,
  records,
  scores: savedScores(),
});

interface SavedScore {
  nickname: string;
  score: number;
  maxCombo: number;
  playedAtDay: string;
  playedAtWeek: string;
}
/** 랭킹 한 벌에 보이는 줄 수 */
const LINES = 20;
const top = (scores: SavedScore[]) => [...scores].sort((a, b) => b.score - a.score).slice(0, LINES);

const savedScores = () => {
  const saved = readJson(SCORES);
  return Array.isArray(saved) ? (saved as SavedScore[]).filter((item) => item?.score > 0) : [];
};

const inScope: Record<LeaderboardScope, (score: SavedScore) => boolean> = {
  today: (score) => score.playedAtDay === getTodayKey(),
  weekly: (score) => score.playedAtWeek === getWeekKey(),
  all: () => true,
};

export const readScores = (scope: LeaderboardScope): LeaderboardEntry[] =>
  top(savedScores().filter(inScope[scope])).map(({ nickname, score, maxCombo }) => ({
    nickname: sanitizeNickname(nickname),
    score,
    maxCombo: Number(maxCombo) || 0,
    mine: false,
  }));

/** 이 기기의 랭킹에 한 판을 넣는다. 세 랭킹 어디에도 보이지 않게 된 줄은 버린다. */
export function addScore(run: Pick<SavedScore, "nickname" | "score" | "maxCombo">) {
  const all = [
    ...savedScores(),
    { ...run, playedAtDay: getTodayKey(), playedAtWeek: getWeekKey() },
  ];
  const shown = new Set(Object.values(inScope).flatMap((within) => top(all.filter(within))));
  return write([[SCORES, JSON.stringify([...shown])]]);
}

export function readPace(best: number) {
  const saved = readObject<{ score: number; trail: number[] }>(PACE);
  // 다른 기기에서 더 높은 기록을 세웠다면 이 기기의 초별 점수는 비교 대상이 아니다
  return saved && Math.round(Number(saved.score)) === best && Array.isArray(saved.trail)
    ? saved.trail
    : null;
}
export const savePace = (score: number, trail: number[]) =>
  write([[PACE, JSON.stringify({ score, trail })]]);

export const guideSeen = () => read(GUIDE_SEEN) !== null;
export const markGuideSeen = () => write([[GUIDE_SEEN, "1"]]);

type Unsent = Api["finishMatch"][0];

/** 끝난 판을 서버가 받을 때까지 둔다. 연결이 끊긴 채 화면을 닫아도 다음에 보낸다. */
export const keepUnsent = (run: Unsent) => write([[UNSENT, JSON.stringify(run)]]);
export const readUnsent = () => {
  const run = readObject<Unsent>(UNSENT);
  return run?.matchId ? (run as Unsent) : null;
};
export function dropUnsent() {
  try {
    localStorage.removeItem(UNSENT);
  } catch {
    // 저장이 막힌 브라우저에는 처음부터 없다
  }
}
