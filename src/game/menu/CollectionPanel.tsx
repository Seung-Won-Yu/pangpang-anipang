import { useLayoutEffect, useRef, useState } from "react";
import type { CharacterDexEntry, SeasonPassStatus } from "@/lib/liveOps";
import { MAX_CHARACTER_LEVEL, type CharacterId } from "@/lib/player";
import { bodyImg, capsuleImg, tileImg } from "../art";
import type { Animal } from "../engine";
import { Icon } from "../icons";
import { Stars, Layout, Meter } from "./parts";
import { characterLevelCost, formatNumber, perkGrowth } from "../rules";

const RARITY: Record<CharacterDexEntry["rarity"], string> = {
  COMMON: "일반",
  RARE: "희귀",
  EPIC: "특급",
};

export function CollectionPanel({
  characters,
  pass,
  mainCharacter,
  stars,
  onSetMainCharacter,
  onLevelUpCharacter,
}: {
  characters: CharacterDexEntry[];
  pass: SeasonPassStatus | null;
  mainCharacter: Animal;
  stars: number;
  onSetMainCharacter: (animal: CharacterId) => void;
  onLevelUpCharacter: (character: CharacterDexEntry) => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      characters.findIndex((item) => item.animal === mainCharacter),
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
    if (at !== index && characters[at]) setIndex(at);
  };
  const pick = (next: number) => {
    heading.current = next === index ? null : next;
    setIndex(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.current!.scrollTo({
      left: next * track.current!.clientWidth,
      behavior: still ? "auto" : "smooth",
    });
  };

  const character = characters[index];
  const isMain = character.animal === mainCharacter;
  const cost = characterLevelCost(character);
  const growth = perkGrowth(character.animal, character.level);
  const topLevel = character.level >= MAX_CHARACTER_LEVEL;
  const { unlock } = character;
  const passTier = pass?.tiers.find((tier) => tier.premium.character === character.animal);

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
            {characters.map((item) => (
              <div key={item.animal} className={item.unlocked ? "" : "locked"}>
                <img
                  src={(item.unlocked ? bodyImg : capsuleImg)[item.animal]}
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
        {characters.map((item, at) => (
          <li key={item.animal}>
            <button
              type="button"
              className={item.unlocked ? "" : "locked"}
              aria-label={`${item.name}${item.unlocked ? "" : ", 잠김"}`}
              aria-pressed={at === index}
              onClick={() => pick(at)}
            >
              <img {...tileImg[item.animal]} sizes="64px" alt="" draggable={false} />
              {!item.unlocked && <Icon name="lock" size={16} />}
            </button>
          </li>
        ))}
      </ul>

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
            onClick={() => onSetMainCharacter(character.animal)}
            disabled={isMain}
          >
            {isMain ? "함께하는 중" : "대표로"}
          </button>
          <button
            type="button"
            className={`btn-secondary ${stars >= cost || topLevel ? "" : "short"}`}
            onClick={() => onLevelUpCharacter(character)}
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
    </Layout>
  );
}
