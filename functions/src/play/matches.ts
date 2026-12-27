import { randomBytes } from "node:crypto";
import { deny, docId, text, type Input } from "../core/input.js";
import { updatePlayer } from "../core/players.js";
import { readyGuildHit } from "../social/guild.js";
import { perDoll, sumDolls } from "../shared/dolls.js";
import {
  finishMatch,
  openMatch,
  quitMatch,
  type Match,
  type RunReport,
} from "../shared/matches.js";
import { clampInt } from "../shared/player.js";
import { runAction, isActionName } from "../shared/records.js";
import { stageOf } from "../shared/stages.js";
import { isRivalLevel, type VersusResult } from "../shared/versus.js";
import { readyScores } from "./scores.js";

const DAY_MS = 86_400_000;
/** 60초 판이라 이보다 빨리 끝날 수 없다. 화면이 시작한 시각과 서버가 적은 시각의 차이만큼 봐준다. */
const MIN_RUN_MS = 55_000;
/** 멈춰 둔 시간까지 넉넉히 받는다 */
const MAX_RUN_MS = DAY_MS;
/** 한 판에서 나올 수 있는 값의 끝. 0.2초마다 미는 봇이 낸 판(칸 2,800, 콤보 340)의 두 배쯤이다. */
const LIMIT = { cells: 6_000, combo: 700, specials: 1_500, fevers: 20 };
/** 봇이 가장 잘한 판도 뽑은 칸 하나에 1,800점쯤이다. 나머지는 미션과 마지막 뽑기 몫이다. */
const scoreLimit = (cells: number) => cells * 4_000 + 50_000;
/** 마지막 뽑기는 칸 수에 넣지 않고 뽑은 인형에만 센다 */
const BOARD_CELLS = 49;

/** 내 기록을 바꾸는 단추. 계산은 화면과 같은 규칙이 한다. */
export async function act(uid: string, { name, input }: Input) {
  if (!isActionName(name)) return deny("invalid-argument", "할 수 없는 일이에요.");
  const values = input && typeof input === "object" ? input : {};
  return updatePlayer(uid, (saved) => {
    const result = runAction(saved.player, name, values);
    return [{ ...saved, player: result.player }, result];
  });
}

export async function startMatch(uid: string, { mode, stage, level, request: asked }: Input) {
  if (mode !== "rush" && mode !== "stage" && mode !== "versus")
    return deny("invalid-argument", "할 수 없는 판이에요.");
  const request = text(asked, 64);
  return updatePlayer(uid, (saved) => {
    // 응답을 받지 못해 다시 부탁한 판이다. 하트를 또 쓰지 않고 열어 둔 판을 준다
    if (saved.open && request && saved.open.request === request)
      return [saved, { player: saved.player, match: saved.open, forfeit: null }];
    let { player } = saved;
    let forfeit: VersusResult | null = null;
    // 질 것 같은 대전에서 앱을 꺼 버려도 다음 판을 시작할 때 진 것으로 셈한다
    if (saved.open?.rival) {
      const quit = quitMatch(player, saved.open);
      player = quit.player;
      forfeit = quit.outcome.versus;
    }
    const at = Number(stage);
    if (mode === "stage" && (!stageOf(at) || at > player.records.stages.currentStage))
      deny("failed-precondition", "아직 열리지 않은 스테이지예요.");
    const { match, player: next } = openMatch(
      player,
      { mode, stage: at, level: isRivalLevel(level) ? level : undefined },
      {
        id: `m_${randomBytes(12).toString("hex")}`,
        seed: randomBytes(16).toString("hex"),
        random: Math.random(),
        paid: true,
      },
    );
    return [
      { ...saved, player: next, open: match && { ...match, request } },
      { player: next, match, forfeit },
    ];
  });
}

/** 화면이 보낸 판의 값을 숫자로 바꾼다. 있을 수 없는 판이면 거절한다. */
function readRun(raw: unknown, match: Match): RunReport {
  const value = (raw ?? {}) as Partial<RunReport>;
  const run: RunReport = {
    score: clampInt(value.score),
    matchedCells: clampInt(value.matchedCells),
    maxCombo: clampInt(value.maxCombo),
    specialTriggers: clampInt(value.specialTriggers),
    specialCreates: clampInt(value.specialCreates),
    feverCount: clampInt(value.feverCount),
    missionDone: value.missionDone === true,
    haul: perDoll((animal) => value.haul?.[animal]),
  };
  const took = Date.now() - match.startedAtMs;
  const possible =
    took >= MIN_RUN_MS &&
    took <= MAX_RUN_MS &&
    run.score <= scoreLimit(run.matchedCells) &&
    run.matchedCells <= LIMIT.cells &&
    sumDolls(run.haul) <= run.matchedCells + BOARD_CELLS &&
    run.maxCombo <= LIMIT.combo &&
    // 콤보 하나에 적어도 세 칸이 든다. 능력으로 몇 콤보를 갖고 시작하기도 한다
    run.maxCombo <= run.matchedCells / 3 + 20 &&
    run.specialTriggers <= LIMIT.specials &&
    // 특수 인형 하나를 만들려면 적어도 네 개를 이어야 한다
    run.specialCreates <= run.matchedCells / 4 + 10 &&
    run.feverCount <= LIMIT.fevers &&
    (run.score === 0 || run.matchedCells >= 3);
  if (!possible) deny("failed-precondition", "판을 확인하지 못해서 저장하지 않았어요.");
  return run;
}

/** 판을 끝낸다. 보상, 순위표, 길드 보스가 한꺼번에 바뀌거나 하나도 바뀌지 않는다. */
export async function finish(uid: string, { matchId, run: raw }: Input) {
  const id = docId(matchId, "판을");
  return updatePlayer(uid, async (saved, tx) => {
    // 응답을 받지 못해 다시 보낸 판이다
    if (saved.last?.id === id)
      return [saved, { player: saved.player, outcome: saved.last.outcome }];
    const match = saved.open;
    if (match?.id !== id)
      return deny("failed-precondition", "이미 끝났거나 찾을 수 없는 판이에요.");

    const run = raw === null ? null : readRun(raw, match);
    const ranked = run && run.score > 0;
    const saveScores = ranked && match.mode !== "stage" ? await readyScores(tx, uid) : null;
    const hitBoss = ranked && saved.guildId ? await readyGuildHit(tx, saved.guildId, uid) : null;

    const { player, outcome } = run
      ? finishMatch(saved.player, match, run)
      : quitMatch(saved.player, match);
    saveScores?.(player.profile, run!);
    hitBoss?.(player.profile, run!.score);
    return [
      { ...saved, player, open: null, last: { id, outcome } },
      { player, outcome },
    ];
  });
}
