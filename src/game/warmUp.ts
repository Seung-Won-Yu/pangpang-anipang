import emptyClaw from "@/assets/claw/empty.webp";
import { TILE_SIZES, tileImg } from "./art";
import { FRAME_SET, FRAME_SIZES } from "./frame";
import { ANIMALS, type Animal } from "./engine";
import { doll } from "./wardrobe";

export const loadPlay = () => import("./PlayScreen");
export const loadResult = () => import("./ResultScreen");
export const loadPanels = () => import("./panels");
export const loadSheets = () => import("./sheets");

/**
 * 지금 화면의 그림과 글꼴이 다 올 때까지 기다린다.
 * 창의 load 신호는 React가 그림을 넣기 전에 나므로 그림을 하나씩 기다린다.
 */
export async function whenShown() {
  await Promise.allSettled(Array.from(document.images, (image) => image.decode()));
  await document.fonts.ready;
}

/**
 * 다음 화면과 판에 나올 그림을 받아 둔다.
 * 첫 화면과 함께 받으면 로고가 그만큼 늦게 뜨므로 whenShown 뒤에 부른다.
 */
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
