import FRAME from "@/assets/machine/frame-1140.webp";
import frame1600 from "@/assets/machine/frame-1600.webp";

export { FRAME };
/** 인형이 앉는 판과 전구 테두리. */
export const FRAME_SET = `${FRAME} 1140w, ${frame1600} 1600w`;
/** 판의 폭. play.css의 --rim과 맞춘다. 넉넉히 적으면 휴대폰이 필요 없는 큰 그림을 받는다 */
export const FRAME_SIZES =
  "(min-width: 900px) and (min-height: 560px) 760px, (min-width: 560px) and (max-height: 559px) calc(100vh - 68px), calc(100vw - 20px)";
