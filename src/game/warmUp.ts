import emptyClaw from "@/assets/claw/empty.webp";
import { TILE_SIZES, tileImg } from "./art";
import { FRAME_SET, FRAME_SIZES } from "./frame";
import { ANIMALS, type Animal } from "./engine";
import { doll } from "./wardrobe";

export const loadPlay = () => import("./PlayScreen");
export const loadResult = () => import("./ResultScreen");
export const loadPanels = () => import("./panels");
export const loadSheets = () => import("./sheets");

/** 첫 화면을 띄운 뒤 한가할 때 다음 화면과 판에 나올 그림을 받아 둔다. */
export function warmUp(buddy: Animal) {
  // 못 받아도 게임은 되고, 화면을 열 때 다시 받는다
  void Promise.allSettled([loadPlay(), loadResult(), loadPanels(), loadSheets()]);
  const frame = new Image();
  frame.sizes = FRAME_SIZES;
  frame.srcset = FRAME_SET;
  for (const src of [doll("body", buddy), doll("claw", buddy), emptyClaw]) new Image().src = src;
  for (const animal of ANIMALS) {
    const image = new Image();
    image.sizes = TILE_SIZES;
    image.srcset = tileImg[animal].srcSet;
  }
}
