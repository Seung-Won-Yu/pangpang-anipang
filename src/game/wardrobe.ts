import { useSyncExternalStore } from "react";
import type { ClothId, DollShelf } from "@shared/dolls";
import { bodyImg, clawImg, joyImg, sadImg } from "./art";
import type { Animal } from "./engine";

const PLAIN = { body: bodyImg, joy: joyImg, sad: sadImg, claw: clawImg };
const files = (found: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(found).map(([path, url]) => [path.split("/").slice(-2).join("/"), url]),
  );
/** scarf-<자세>/<동물>.webp */
const SCARF = files(
  import.meta.glob("../assets/scarf-*/*.webp", { eager: true, import: "default", query: "?url" }),
);
const MAT = files(
  import.meta.glob("../assets/mat/*.webp", { eager: true, import: "default", query: "?url" }),
);

/** 판에 까는 천. 처음부터 있는 천은 판 그림 그대로라 따로 없다 */
export const matImg = (cloth: ClothId) => MAT[`mat/${cloth}.webp`] as string | undefined;
export const patchImg = (cloth: ClothId) => MAT[`mat/${cloth}-patch.webp`];
export const scarfImg = (animal: Animal) => SCARF[`scarf-body/${animal}.webp`];

type Look = Pick<DollShelf, "cloth" | "dressed">;
let look: Look = { cloth: "plain", dressed: [] };
const watchers = new Set<() => void>();
const watch = (run: () => void) => {
  watchers.add(run);
  return () => void watchers.delete(run);
};

/** 고른 천과 목도리를 모든 화면에 입힌다. */
export function wear({ cloth, dressed }: Look) {
  if (cloth === look.cloth && dressed.join() === look.dressed.join()) return;
  look = { cloth, dressed };
  watchers.forEach((run) => run());
}

export const useLook = () => useSyncExternalStore(watch, () => look);

/** 지금 차림의 인형 그림. */
export const doll = (kind: keyof typeof PLAIN, animal: Animal) =>
  look.dressed.includes(animal) ? SCARF[`scarf-${kind}/${animal}.webp`] : PLAIN[kind][animal];
