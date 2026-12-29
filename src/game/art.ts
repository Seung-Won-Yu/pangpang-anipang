import puppyIdle from "@/assets/body/puppy.webp";
import catIdle from "@/assets/body/cat.webp";
import rabbitIdle from "@/assets/body/rabbit.webp";
import bearIdle from "@/assets/body/bear.webp";
import pandaIdle from "@/assets/body/panda.webp";
import chickIdle from "@/assets/body/chick.webp";
import puppyJoy from "@/assets/joy/puppy.webp";
import catJoy from "@/assets/joy/cat.webp";
import rabbitJoy from "@/assets/joy/rabbit.webp";
import bearJoy from "@/assets/joy/bear.webp";
import pandaJoy from "@/assets/joy/panda.webp";
import chickJoy from "@/assets/joy/chick.webp";
import puppySad from "@/assets/sad/puppy.webp";
import catSad from "@/assets/sad/cat.webp";
import rabbitSad from "@/assets/sad/rabbit.webp";
import bearSad from "@/assets/sad/bear.webp";
import pandaSad from "@/assets/sad/panda.webp";
import chickSad from "@/assets/sad/chick.webp";
import puppyClaw from "@/assets/claw/puppy.webp";
import catClaw from "@/assets/claw/cat.webp";
import rabbitClaw from "@/assets/claw/rabbit.webp";
import bearClaw from "@/assets/claw/bear.webp";
import pandaClaw from "@/assets/claw/panda.webp";
import chickClaw from "@/assets/claw/chick.webp";
import puppyCapsule from "@/assets/capsule/puppy.webp";
import catCapsule from "@/assets/capsule/cat.webp";
import rabbitCapsule from "@/assets/capsule/rabbit.webp";
import bearCapsule from "@/assets/capsule/bear.webp";
import pandaCapsule from "@/assets/capsule/panda.webp";
import chickCapsule from "@/assets/capsule/chick.webp";
import puppy160 from "@/assets/tiles/puppy-160.webp";
import puppy288 from "@/assets/tiles/puppy-288.webp";
import cat160 from "@/assets/tiles/cat-160.webp";
import cat288 from "@/assets/tiles/cat-288.webp";
import rabbit160 from "@/assets/tiles/rabbit-160.webp";
import rabbit288 from "@/assets/tiles/rabbit-288.webp";
import bear160 from "@/assets/tiles/bear-160.webp";
import bear288 from "@/assets/tiles/bear-288.webp";
import panda160 from "@/assets/tiles/panda-160.webp";
import panda288 from "@/assets/tiles/panda-288.webp";
import chick160 from "@/assets/tiles/chick-160.webp";
import chick288 from "@/assets/tiles/chick-288.webp";
import type { Animal } from "./engine";

/** 평소 표정의 인형. 세 표정은 크기와 자리가 똑같아 그림만 바꿔 끼울 수 있다. */
export const bodyImg: Record<Animal, string> = {
  puppy: puppyIdle,
  cat: catIdle,
  rabbit: rabbitIdle,
  bear: bearIdle,
  panda: pandaIdle,
  chick: chickIdle,
};

/** 신난 인형. */
export const joyImg: Record<Animal, string> = {
  puppy: puppyJoy,
  cat: catJoy,
  rabbit: rabbitJoy,
  bear: bearJoy,
  panda: pandaJoy,
  chick: chickJoy,
};

/** 풀이 죽은 인형. */
export const sadImg: Record<Animal, string> = {
  puppy: puppySad,
  cat: catSad,
  rabbit: rabbitSad,
  bear: bearSad,
  panda: pandaSad,
  chick: chickSad,
};

/** 집게에 매달린 인형. 줄은 그림 맨 위까지 이어진다. */
export const clawImg: Record<Animal, string> = {
  puppy: puppyClaw,
  cat: catClaw,
  rabbit: rabbitClaw,
  bear: bearClaw,
  panda: pandaClaw,
  chick: chickClaw,
};

/** 아직 열지 않은 뽑기 캡슐. */
export const capsuleImg: Record<Animal, string> = {
  puppy: puppyCapsule,
  cat: catCapsule,
  rabbit: rabbitCapsule,
  bear: bearCapsule,
  panda: pandaCapsule,
  chick: chickCapsule,
};

/** 보드 블록 한 칸이 화면에서 차지하는 폭. 판 폭(play.css의 --rim)을 7.6으로 나눈 값 */
export const TILE_SIZES =
  "(min-width: 900px) and (min-height: 560px) 100px, (min-width: 560px) and (max-height: 559px) calc((100vh - 68px) / 7.6), calc((100vw - 20px) / 7.6)";

/** 보드 블록. 화면 배율에 맞는 크기를 골라 쓴다. */
export const tileImg: Record<Animal, { src: string; srcSet: string }> = {
  puppy: { src: puppy288, srcSet: `${puppy160} 160w, ${puppy288} 288w` },
  cat: { src: cat288, srcSet: `${cat160} 160w, ${cat288} 288w` },
  rabbit: { src: rabbit288, srcSet: `${rabbit160} 160w, ${rabbit288} 288w` },
  bear: { src: bear288, srcSet: `${bear160} 160w, ${bear288} 288w` },
  panda: { src: panda288, srcSet: `${panda160} 160w, ${panda288} 288w` },
  chick: { src: chick288, srcSet: `${chick160} 160w, ${chick288} 288w` },
};
