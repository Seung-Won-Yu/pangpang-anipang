import { useLayoutEffect, useRef, useState } from "react";
import {
  MAX_CHARACTER_LEVEL,
  characterName,
  levelCost,
  type CharacterDexEntry,
} from "@shared/characters";
import {
  canClaimDoll,
  dollRate,
  dollStep,
  hasOutfit,
  ownedCloths,
  type ClothId,
} from "@shared/dolls";
import type { CharacterId } from "@shared/player";
import type { Player } from "@shared/records";
import { isOnline } from "@/lib/firebaseConfig";
import { capsuleImg, tileImg } from "../art";
import { ANIMALS } from "../engine";
import { Icon } from "../icons";
import { isStill } from "../motion";
import { formatNumber, perkGrowth } from "../rules";
import type { RewardStatus } from "../useRewards";
import { doll, patchImg, scarfImg } from "../wardrobe";
import { Group, Item, Layout, Meter, Stars } from "./parts";

const CLOTHS: ClothId[] = ["plain", ...ANIMALS, "gold"];

const RARITY: Record<CharacterDexEntry["rarity"], string> = {
  COMMON: "일반",
  RARE: "희귀",
  EPIC: "특급",
};

const clothName = (cloth: ClothId) =>
  cloth === "plain" ? "바다 천" : cloth === "gold" ? "금빛 천" : `${characterName(cloth)} 천`;

export function CollectionPanel({
  player: { profile, records },
  status: { dex, pass },
  today,
  onSetMain,
  onLevelUp,
  onClaimGathered,
  onPickCloth,
  onChangeOutfit,
  onNotify,
}: {
  player: Player;
  status: RewardStatus;
  today: string;
  onSetMain: (animal: CharacterId) => void;
  onLevelUp: (character: CharacterDexEntry) => void;
  onClaimGathered: (animal: CharacterId) => void;
  onPickCloth: (cloth: ClothId) => void;
  onChangeOutfit: (animal: CharacterId) => void;
  onNotify: (text: string) => void;
}) {
  const { mainCharacter, stars } = profile;
  const { dolls } = records;
  const cloths = ownedCloths(dolls, profile);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      dex.findIndex((item) => item.animal === mainCharacter),
    ),
  );
  const track = useRef<HTMLDivElement>(null);
  /** 아래 그림을 눌러 넘기는 동안에는 지나치는 동물을 고르지 않는다 */
  const heading = useRef<number | null>(null);

  useLayoutEffect(() => {
    track.current!.scrollLeft = index * track.current!.clientWidth;
    // 처음 열 때 대표 동물 자리에서 시작한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrolled = () => {
    const { scrollLeft, clientWidth } = track.current!;
    const at = Math.round(scrollLeft / clientWidth);
    if (heading.current !== null) {
      if (heading.current === at) heading.current = null;
      return;
    }
    if (at !== index && dex[at]) setIndex(at);
  };
  const pick = (next: number) => {
    heading.current = next === index ? null : next;
    setIndex(next);
    track.current!.scrollTo({
      left: next * track.current!.clientWidth,
      behavior: isStill() ? "auto" : "smooth",
    });
  };

  const character = dex[index];
  const isMain = character.animal === mainCharacter;
  const cost = levelCost(character.level);
  const growth = perkGrowth(character.animal, character.level);
  const topLevel = character.level >= MAX_CHARACTER_LEVEL;
  const { unlock } = character;
  const passTier =
    isOnline(profile) && pass.tiers.find((tier) => tier.premium?.character === character.animal);
  const { animal, name } = character;
  const rate = dollRate(animal, mainCharacter, today);
  const count = dolls.counts[animal];
  const step = dollStep(dolls.claimed[animal]);

  return (
    <Layout
      stage={
        <>
          <div
            ref={track}
            className="dex-track"
            onScroll={scrolled}
            onPointerDown={() => {
              heading.current = null;
            }}
            tabIndex={-1}
            aria-hidden="true"
          >
            {dex.map((item) => (
              <div key={item.animal} className={item.unlocked ? "" : "locked"}>
                <img
                  src={item.unlocked ? doll("body", item.animal) : capsuleImg[item.animal]}
                  alt=""
                  loading={item === character ? "eager" : "lazy"}
                  draggable={false}
                />
              </div>
            ))}
          </div>
          <strong className="pose-title">{character.name}</strong>
        </>
      }
    >
      <ul className="dex-list" aria-label="동물 고르기">
        {dex.map((item, at) => (
          <li key={item.animal}>
            <button
              type="button"
              className={item.unlocked ? "" : "locked"}
              aria-label={`${item.name}${item.unlocked ? "" : ", 잠김"}${canClaimDoll(dolls, item.animal) ? ", 받을 선물 있음" : ""}`}
              aria-pressed={at === index}
              onClick={() => pick(at)}
            >
              <img {...tileImg[item.animal]} sizes="64px" alt="" draggable={false} />
              {!item.unlocked && <Icon name="lock" size={16} />}
              {canClaimDoll(dolls, item.animal) && <i className="dot" />}
            </button>
          </li>
        ))}
      </ul>

      <Group
        title={`뽑은 ${name}`}
        note={
          rate > 2
            ? "오늘은 세 배로 세요"
            : isMain
              ? "대표라서 두 배로 세요"
              : rate > 1
                ? "오늘은 두 배로 세요"
                : "대표로 하면 두 배로 세요"
        }
      >
        <div className="row">
          {step.stars ? (
            <Item kind="star" />
          ) : (
            <img
              className={step.cloth ? "patch" : "patch bare"}
              src={step.cloth ? patchImg(animal) : scarfImg(animal)}
              alt=""
              draggable={false}
            />
          )}
          <div className="row-text">
            <strong>
              {step.stars ? `별 ${step.stars}개` : step.cloth ? `${name} 천` : `${name} 목도리`}
            </strong>
            <Meter value={count / step.goal} label={`${formatNumber(step.goal)}개 모으기`} />
            <small className="num">
              {formatNumber(count)} / {formatNumber(step.goal)}
            </small>
          </div>
          {canClaimDoll(dolls, animal) && (
            <button type="button" className="btn-small" onClick={() => onClaimGathered(animal)}>
              받기
            </button>
          )}
        </div>
        {hasOutfit(dolls, animal) && (
          <button type="button" className="btn-secondary" onClick={() => onChangeOutfit(animal)}>
            {dolls.dressed.includes(animal) ? "목도리 벗기" : "목도리 두르기"}
          </button>
        )}
      </Group>

      <div className={`group collection-card ${character.unlocked ? "" : "locked"}`}>
        <div className="group-head">
          <h2>{character.role}</h2>
          <span className="num">
            {RARITY[character.rarity]}
            {character.unlocked && ` · 레벨 ${character.level}`}
          </span>
        </div>
        <p>{character.skill}</p>
        {character.unlocked && (
          <p className="dex-growth num">
            {growth.label} <b>{growth.now}</b>
            {growth.next && <span>다음 레벨 {growth.next}</span>}
          </p>
        )}
        {!character.unlocked && passTier && (
          <p className="quiet">패스 {passTier.level}레벨 프리미엄 보상으로도 만나요</p>
        )}
        {character.plays + character.affinity > 0 && (
          <p className="quiet num">
            함께 {formatNumber(character.plays)}판, 친밀도 {formatNumber(character.affinity)}
          </p>
        )}
      </div>

      {character.unlocked ? (
        <div className="actions even">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSetMain(animal)}
            disabled={isMain}
          >
            {isMain ? "함께하는 중" : "대표로"}
          </button>
          <button
            type="button"
            className={`btn-secondary ${stars >= cost || topLevel ? "" : "short"}`}
            onClick={() => onLevelUp(character)}
            disabled={topLevel}
          >
            {topLevel ? (
              "가장 높은 레벨"
            ) : (
              <>
                레벨 올리기 <Stars value={cost} />
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="dex-lock">
          <p>
            <Icon name="lock" size={20} />
            {unlock?.label ?? "아직 만날 수 없어요"}
          </p>
          {unlock && (
            <div className="dex-count">
              <Meter value={unlock.value / unlock.goal} label={unlock.label} />
              <span className="num">
                {formatNumber(Math.min(unlock.value, unlock.goal))} / {formatNumber(unlock.goal)}
              </span>
            </div>
          )}
        </div>
      )}

      <Group title="판에 까는 천" note={clothName(dolls.cloth)}>
        <ul className="cloths">
          {CLOTHS.map((cloth) => {
            const owned = cloths.includes(cloth);
            return (
              <li key={cloth}>
                <button
                  type="button"
                  className={owned ? "" : "locked"}
                  aria-label={`${clothName(cloth)}${owned ? "" : ", 잠김"}`}
                  aria-pressed={cloth === dolls.cloth}
                  onClick={() =>
                    owned
                      ? onPickCloth(cloth)
                      : onNotify(
                          cloth === "gold"
                            ? "시즌 패스 30단계에서 얻어요."
                            : `${characterName(cloth as CharacterId)} 500개를 모으면 얻어요.`,
                        )
                  }
                >
                  <img src={patchImg(cloth)} alt="" draggable={false} />
                  {!owned && <Icon name="lock" size={16} />}
                </button>
              </li>
            );
          })}
        </ul>
      </Group>
    </Layout>
  );
}
