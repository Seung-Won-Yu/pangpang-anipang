import { getTodayKey, getWeekKey } from "./calendar.js";
import { openReached, levelUp } from "./characters.js";
import {
  dollShelf,
  ownedCloths,
  takeDollGift,
  toggleOutfit,
  type ClothId,
  type DollShelf,
} from "./dolls.js";
import {
  checkinStatus,
  claimCheckin,
  claimWeekly,
  weeklyStatus,
  type CheckinRecord,
  type WeeklyMissionStatus,
} from "./missions.js";
import {
  isCharacterId,
  recoverHearts,
  sanitizeNickname,
  type CharacterId,
  type PlayerInventory,
  type PlayerProfile,
} from "./player.js";
import {
  claimPass,
  currentSeason,
  openSeason,
  passRecord,
  type PassRecord,
  type SeasonPassReward,
  type SeasonPassTrack,
} from "./season.js";
import { buyWithStars } from "./shop.js";
import { stageMisses, stageProgress, type StageProgress } from "./stages.js";
import { recentScores } from "./versus.js";

/** 프로필 말고도 사람마다 쌓이는 기록. 기기에서는 항목마다 따로 저장한다. */
export interface PlayerRecords {
  checkin: CheckinRecord;
  weekly: WeeklyMissionStatus;
  stages: StageProgress;
  /** 스테이지마다 이어서 놓친 횟수 */
  misses: Record<string, number>;
  /** 아직 시즌을 연 적이 없으면 null */
  pass: PassRecord | null;
  dolls: DollShelf;
  recent: number[];
}

/** 한 사람의 모든 기록. 규칙 함수는 이것을 받아 바뀐 것을 돌려주고, 저장은 부른 쪽이 한다. */
export interface Player {
  profile: PlayerProfile;
  records: PlayerRecords;
}

type Raw = Partial<Record<keyof PlayerRecords, unknown>>;
const part = <T>(value: unknown) =>
  (value && typeof value === "object" ? value : null) as Partial<T> | null;

/** 저장된 기록을 읽는다. 빠졌거나 틀린 값은 처음 상태로 채운다. */
export function readRecords(raw: Raw, profile: PlayerProfile, now = Date.now()): PlayerRecords {
  const { lastClaimedKey, cycleDay } = checkinStatus(
    part<CheckinRecord>(raw.checkin),
    getTodayKey(now),
  );
  return {
    checkin: { lastClaimedKey, cycleDay },
    weekly: weeklyStatus(part(raw.weekly), getWeekKey(now)),
    stages: stageProgress(part(raw.stages)),
    misses: stageMisses(part(raw.misses)),
    pass: passRecord(part(raw.pass)),
    dolls: dollShelf(part(raw.dolls), profile),
    recent: recentScores(raw.recent),
  };
}

/** 그동안 바뀐 것을 맞춘다. 하트가 차고, 날과 주와 시즌이 넘어가고, 조건을 채운 동물이 열린다. */
export function refresh(player: Player, now = Date.now()): { player: Player; seasonPaid: boolean } {
  const { records } = player;
  const hearted = recoverHearts(player.profile, now);
  const season = openSeason(hearted, records.pass, currentSeason(getTodayKey(now)));
  const week = getWeekKey(now);
  return {
    player: {
      profile: openReached(season.profile).profile,
      records: {
        ...records,
        pass: season.pass,
        weekly: records.weekly.weekKey === week ? records.weekly : weeklyStatus(null, week),
      },
    },
    seasonPaid: season.paid,
  };
}

/** 단추 하나로 하는 일과 거기에 넘기는 값 */
export interface Actions {
  /** 하는 일 없이 그동안 바뀐 것만 맞춘다 */
  refresh: Record<string, never>;
  rename: { nickname: string };
  checkin: Record<string, never>;
  weekly: { missionId: string };
  pass: { level: number; track: SeasonPassTrack };
  buy: { itemId: string };
  /** 판에서 가진 도움 아이템을 하나 쓴다 */
  useItem: { item: keyof PlayerInventory };
  main: { animal: CharacterId };
  levelUp: { animal: CharacterId };
  doll: { animal: CharacterId };
  cloth: { cloth: ClothId };
  outfit: { animal: CharacterId };
}
export type ActionName = keyof Actions;

export interface ActionResult {
  player: Player;
  done: boolean;
  /** 하지 못한 이유 */
  message: string;
  /** 받은 것 */
  reward?: Partial<SeasonPassReward> & { cloth?: boolean; outfit?: boolean };
  /** 시즌이 바뀌어 지난 시즌에 안 받은 보상을 넣어 줬다 */
  seasonPaid?: boolean;
}

type Run<Name extends ActionName> = (
  player: Player,
  input: Partial<Actions[Name]>,
  now: number,
) => ActionResult;

const done = (player: Player, reward?: ActionResult["reward"]): ActionResult => ({
  player,
  done: true,
  message: "",
  reward,
});
const no = (player: Player, message: string): ActionResult => ({ player, done: false, message });
const addStars = (profile: PlayerProfile, stars: number) => ({
  ...profile,
  stars: profile.stars + stars,
});
const NOT_MET = "아직 만나지 못한 동물이에요.";

const RUN: { [Name in ActionName]: Run<Name> } = {
  refresh: (player) => done(player),

  rename: ({ profile, records }, { nickname }) =>
    done({ profile: { ...profile, nickname: sanitizeNickname(nickname) }, records }),

  checkin: (player, _, now) => {
    const { status, stars } = claimCheckin(player.records.checkin, getTodayKey(now));
    if (!stars) return no(player, "오늘 출석 보상은 이미 받았어요.");
    const { lastClaimedKey, cycleDay } = status;
    return done(
      {
        profile: addStars(player.profile, stars),
        records: { ...player.records, checkin: { lastClaimedKey, cycleDay } },
      },
      { stars },
    );
  },

  weekly: (player, { missionId = "" }) => {
    const { status, stars, message } = claimWeekly(player.records.weekly, missionId);
    if (!stars) return no(player, message);
    return done(
      {
        profile: addStars(player.profile, stars),
        records: { ...player.records, weekly: status },
      },
      { stars },
    );
  },

  pass: (player, { level = 0, track = "free" }, now) => {
    const season = currentSeason(getTodayKey(now));
    const { pass } = player.records;
    if (!pass || (track !== "free" && track !== "premium"))
      return no(player, "패스를 불러오지 못했어요.");
    const claimed = claimPass(player.profile, pass, season, level, track);
    if (!claimed.reward) return no(player, claimed.message);
    return done(
      { profile: claimed.profile, records: { ...player.records, pass: claimed.pass } },
      claimed.reward,
    );
  },

  buy: ({ profile, records }, { itemId = "" }) => {
    const sold = buyWithStars(profile, itemId);
    const player = { profile: sold.profile, records };
    return sold.bought ? done(player) : no(player, sold.message);
  },

  useItem: (player, { item }) => {
    const { profile, records } = player;
    if (!item || !Object.hasOwn(profile.inventory, item) || profile.inventory[item] < 1)
      return no(player, "가진 아이템이 없어요.");
    const inventory = { ...profile.inventory, [item]: profile.inventory[item] - 1 };
    return done({ profile: { ...profile, inventory }, records });
  },

  main: (player, { animal }) => {
    if (!isCharacterId(animal) || !player.profile.unlockedCharacters.includes(animal))
      return no(player, NOT_MET);
    return done({ ...player, profile: { ...player.profile, mainCharacter: animal } });
  },

  levelUp: (player, { animal }) => {
    if (!isCharacterId(animal)) return no(player, NOT_MET);
    const { profile, leveled, cost } = levelUp(player.profile, animal);
    if (!leveled) return no(player, cost ? `별 ${cost}개가 필요해요.` : "더 올릴 수 없어요.");
    return done({ ...player, profile });
  },

  doll: (player, { animal }) => {
    const gift = isCharacterId(animal) ? takeDollGift(player.records.dolls, animal) : null;
    if (!gift) return no(player, "아직 받을 선물이 없어요.");
    const { stars = 0, cloth, outfit } = gift.step;
    return done(
      {
        profile: addStars(player.profile, stars),
        records: { ...player.records, dolls: gift.shelf },
      },
      { stars, cloth, outfit },
    );
  },

  cloth: (player, { cloth }) => {
    const { dolls } = player.records;
    if (!cloth || !ownedCloths(dolls, player.profile).includes(cloth))
      return no(player, "아직 얻지 못한 천이에요.");
    return done({ ...player, records: { ...player.records, dolls: { ...dolls, cloth } } });
  },

  outfit: (player, { animal }) => {
    if (!isCharacterId(animal)) return no(player, NOT_MET);
    const dolls = toggleOutfit(player.records.dolls, animal);
    return done({ ...player, records: { ...player.records, dolls } });
  },
};

export const isActionName = (value: unknown): value is ActionName =>
  typeof value === "string" && Object.hasOwn(RUN, value);

/** 그동안 바뀐 것을 먼저 맞추고 일을 한다. 화면도 서버도 기록을 이 함수로만 바꾼다. */
export function runAction<Name extends ActionName>(
  player: Player,
  name: Name,
  input: Partial<Actions[Name]>,
  now = Date.now(),
): ActionResult {
  const fresh = refresh(player, now);
  // 화면을 켜 둔 채 달이 바뀌었으면 누른 보상도 지난 시즌 것이다
  const result =
    name === "pass" && fresh.seasonPaid
      ? no(fresh.player, "새 시즌이 열렸어요. 지난 시즌 보상은 모두 넣어 뒀어요.")
      : RUN[name](fresh.player, input, now);
  return { ...result, seasonPaid: fresh.seasonPaid };
}
