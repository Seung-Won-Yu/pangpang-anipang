/** 화면과 서버가 함께 쓰는 규칙(src/shared)의 시험. 빌드한 lib를 읽는다. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { getTodayKey, getWeekKey, nextDayIso, nextWeekIso } from "../lib/shared/calendar.js";
import { finishMatch, openMatch, quitMatch } from "../lib/shared/matches.js";
import { normalizeProfile } from "../lib/shared/player.js";
import { readRecords, refresh, runAction } from "../lib/shared/records.js";
import { currentSeason } from "../lib/shared/season.js";

const DAY = 86_400_000;
/** 2026년 12월 16일 수요일 낮 12시(한국 시간) */
const NOON = Date.parse("2026-12-16T12:00:00+09:00");

const newPlayer = (profile = {}, records = {}, now = NOON) => {
  const ready = normalizeProfile("tester", profile, "시험", "local", now);
  return refresh({ profile: ready, records: readRecords(records, ready, now) }, now).player;
};
const haul = { puppy: 60, cat: 0, rabbit: 0, bear: 0, panda: 0, chick: 0 };
const goodRun = {
  score: 40_000,
  matchedCells: 200,
  maxCombo: 12,
  specialTriggers: 5,
  specialCreates: 6,
  feverCount: 2,
  missionDone: true,
  haul,
};
const start = (player, ask, paid = true, now = NOON) =>
  openMatch(player, ask, { id: "m_test", seed: "seed", random: 0.5, paid }, now);

test("날과 주는 한국 시간으로 넘어간다", () => {
  assert.equal(getTodayKey(Date.parse("2026-12-15T14:59:59Z")), "2026-12-15");
  assert.equal(getTodayKey(Date.parse("2026-12-15T15:00:00Z")), "2026-12-16");
  assert.equal(getWeekKey(Date.parse("2026-12-28T00:00:00+09:00")), "2026-W53");
  assert.equal(getWeekKey(Date.parse("2027-01-04T00:00:00+09:00")), "2027-W01");
  assert.equal(nextDayIso("2026-12-31"), "2026-12-31T15:00:00.000Z");
  assert.equal(nextWeekIso("2026-12-16"), "2026-12-20T15:00:00.000Z");
});

test("하트는 8분에 하나씩 차고 다섯 개를 넘지 않는다", () => {
  const spent = { hearts: 2, lastHeartAt: NOON };
  const after = (minutes) => newPlayer(spent, {}, NOON + minutes * 60_000).profile.hearts;
  assert.equal(after(7), 2);
  assert.equal(after(8), 3);
  assert.equal(after(25), 5);
  assert.equal(after(600), 5);
});

test("틀린 값이 저장돼 있어도 처음 값으로 읽는다", () => {
  const { profile, records } = newPlayer(
    { hearts: "많이", stars: -5, inventory: null, mainCharacter: "용", lastHeartAt: NOON * 2 },
    { weekly: "x", dolls: 3, recent: {}, stages: { stars: { 99: 3 } }, misses: null },
  );
  assert.equal(profile.hearts, 5);
  assert.equal(profile.stars, 0);
  assert.equal(profile.mainCharacter, "puppy");
  assert.deepEqual(records.recent, []);
  assert.deepEqual(records.stages.stars, {});
});

test("출석은 하루에 한 번이고 이레마다 처음으로 돌아간다", () => {
  let player = newPlayer();
  const got = [];
  for (let day = 0; day < 8; day++) {
    const result = runAction(player, "checkin", {}, NOON + day * DAY);
    got.push(result.reward.stars);
    player = result.player;
    assert.equal(runAction(player, "checkin", {}, NOON + day * DAY).done, false);
  }
  assert.deepEqual(got, [20, 30, 40, 60, 80, 100, 150, 20]);
  assert.equal(runAction(player, "checkin", {}, NOON + 10 * DAY).reward.stars, 20);
});

test("하트가 없으면 판을 열지 못한다", () => {
  const empty = newPlayer({ hearts: 0, lastHeartAt: NOON });
  assert.equal(start(empty, { mode: "rush" }).match, null);
  assert.ok(start(empty, { mode: "rush" }, false).match);
});

test("끝난 판이 보상, 미션, 인형, 최근 점수에 한 번씩 쌓인다", () => {
  const { player, match } = start(newPlayer(), { mode: "rush" });
  assert.equal(player.profile.hearts, 4);
  const done = finishMatch(player, match, goodRun, NOON + 60_000);
  const { profile, records } = done.player;
  assert.equal(profile.totalPlays, 1);
  assert.equal(profile.bestScore, 40_000);
  assert.equal(profile.xp, 150 + 100 + 20 + 40);
  assert.equal(profile.stars, done.outcome.stars);
  assert.equal(records.recent[0], 40_000);
  assert.ok(records.dolls.counts.puppy >= 120, "대표 인형은 두 배로 센다");
  assert.equal(records.weekly.missions[0].progress, 60);
  assert.deepEqual(done.outcome.opened, ["cat"]);
});

test("자정을 넘겨 끝난 판은 시작한 날의 도전으로 친다", () => {
  const late = Date.parse("2026-12-16T23:59:20+09:00");
  const saved = { streak: 6, lastDailyKey: "2026-12-15", completedDailyKeys: ["2026-12-15"] };
  const { player, match } = start(newPlayer(saved, {}, late), { mode: "rush" }, true, late);
  // 어느 도전이 걸려도 해내는 판
  const run = { ...goodRun, score: 900_000, matchedCells: 900, maxCombo: 90, feverCount: 9 };
  const { player: after, outcome } = finishMatch(player, match, run, late + 65_000);
  assert.equal(outcome.dailyCompleted, true);
  assert.equal(outcome.streakGift, true);
  assert.deepEqual([after.profile.streak, after.profile.lastDailyKey], [7, "2026-12-16"]);
});

test("0점이면 하트를 돌려주고 아무것도 쌓지 않는다", () => {
  const { player, match } = start(newPlayer(), { mode: "rush" });
  const { player: after, outcome } = finishMatch(player, match, { ...goodRun, score: 0 }, NOON);
  assert.equal(after.profile.hearts, 5);
  assert.equal(after.profile.totalPlays, 0);
  assert.equal(outcome.refunded, true);
});

test("대전은 0점이나 도중에 나가기도 진 것이다", () => {
  const { player, match } = start(newPlayer(), { mode: "versus", level: "hard" });
  const zero = finishMatch(player, match, { ...goodRun, score: 0 }, NOON);
  const quit = quitMatch(player, match, NOON);
  for (const { player: after, outcome } of [zero, quit]) {
    assert.equal(outcome.versus.won, false);
    assert.equal(after.profile.rp, 986);
    assert.equal(after.profile.stars, 0);
  }
  const won = finishMatch(player, match, { ...goodRun, score: match.rival.score }, NOON);
  assert.equal(won.outcome.versus.won, true);
  assert.equal(won.player.profile.rp, 1038);
});

test("월드 판은 별만큼만 보상을 주고 최고 점수에 넣지 않는다", () => {
  let player = newPlayer();
  const play = (score) => {
    const opened = start(player, { mode: "stage", stage: 1 });
    const done = finishMatch(opened.player, opened.match, { ...goodRun, score }, NOON);
    player = done.player;
    return done.outcome.stage;
  };
  assert.equal(play(5_000).stars, 0);
  assert.equal(play(5_000).help, true);
  assert.equal(player.records.stages.currentStage, 1);
  assert.deepEqual(play(20_000), { stage: 1, stars: 2, before: 0, help: false });
  assert.equal(play(40_000).before, 2);
  assert.equal(player.records.stages.currentStage, 2);
  assert.equal(player.profile.bestScore, 0);
});

test("상점은 별이 모자라거나 하트가 가득 차면 팔지 않는다", () => {
  const buy = (player, itemId) => runAction(player, "buy", { itemId }, NOON);
  const rich = newPlayer({ stars: 1000 });
  assert.equal(buy(rich, "heart-1").done, false);
  assert.equal(buy(newPlayer({ stars: 10 }), "hammer-2").done, false);
  assert.equal(buy(rich, "vip-monthly").done, false);
  const bought = buy(rich, "hammer-2").player.profile;
  assert.equal(bought.stars, 900);
  assert.equal(bought.inventory.hammer, 2);
});

test("시즌이 바뀌면 안 받은 보상을 넣고 새로 시작한다", () => {
  const pass = { seasonId: "month-2026-11", startXp: 0, free: [1], premium: [] };
  const profile = normalizeProfile("t", { xp: 5000 }, "", "local", NOON);
  const saved = { profile, records: readRecords({ pass }, profile, NOON) };
  const { player, seasonPaid } = refresh(saved, NOON);
  assert.equal(seasonPaid, true);
  assert.equal(player.profile.stars, 20);
  assert.equal(player.profile.inventory.hint, 3);
  assert.equal(player.records.pass.seasonId, currentSeason("2026-12-16").id);
  assert.equal(refresh(player, NOON).seasonPaid, false);
});

test("패스 보상은 열린 단계만 한 번 받는다", () => {
  const pass = { seasonId: "month-2026-12", startXp: 0, free: [], premium: [] };
  const player = newPlayer({ xp: 2400 }, { pass });
  const claim = (from, level, track = "free") => runAction(from, "pass", { level, track }, NOON);
  const first = claim(player, 1);
  assert.equal(first.reward.stars, 10);
  assert.equal(claim(first.player, 1).done, false);
  assert.equal(claim(player, 3).done, false);
  assert.equal(claim(player, 1, "premium").done, false);
});

test("인형 선물은 모은 만큼 차례로 받는다", () => {
  const dolls = { counts: { cat: 600 }, claimed: {}, cloth: "gold", dressed: ["cat"] };
  let player = newPlayer({}, { dolls });
  assert.equal(player.records.dolls.cloth, "plain", "얻지 않은 천은 깔 수 없다");
  const take = () => runAction(player, "doll", { animal: "cat" }, NOON);
  const first = take();
  assert.equal(first.reward.stars, 50);
  player = first.player;
  player = take().player;
  assert.equal(player.records.dolls.cloth, "cat");
  assert.equal(take().done, false);
});

test("만나지 않은 동물은 대표로 고르거나 키울 수 없다", () => {
  const player = newPlayer({ stars: 500 });
  assert.equal(runAction(player, "main", { animal: "panda" }, NOON).done, false);
  assert.equal(runAction(player, "levelUp", { animal: "panda" }, NOON).done, false);
  assert.equal(runAction(player, "levelUp", { animal: "puppy" }, NOON).player.profile.stars, 420);
});

test("가진 것보다 많이 쓸 수 없다", () => {
  const player = newPlayer({ inventory: { hammer: 1 } });
  const used = runAction(player, "useItem", { item: "hammer" }, NOON);
  assert.equal(used.player.profile.inventory.hammer, 0);
  assert.equal(runAction(used.player, "useItem", { item: "hammer" }, NOON).done, false);
  assert.equal(runAction(player, "useItem", { item: "constructor" }, NOON).done, false);
});
