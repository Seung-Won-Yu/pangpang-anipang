import bearImg from "@/assets/bear.webp";
import catImg from "@/assets/cat.webp";
import chickImg from "@/assets/chick.webp";
import pandaImg from "@/assets/panda.webp";
import puppyImg from "@/assets/puppy.webp";
import rabbitImg from "@/assets/rabbit.webp";
import bearBody from "@/assets/body/bear.webp";
import catBody from "@/assets/body/cat.webp";
import chickBody from "@/assets/body/chick.webp";
import pandaBody from "@/assets/body/panda.webp";
import puppyBody from "@/assets/body/puppy.webp";
import rabbitBody from "@/assets/body/rabbit.webp";
import bear160 from "@/assets/tiles/bear-160.webp";
import bear288 from "@/assets/tiles/bear-288.webp";
import cat160 from "@/assets/tiles/cat-160.webp";
import cat288 from "@/assets/tiles/cat-288.webp";
import chick160 from "@/assets/tiles/chick-160.webp";
import chick288 from "@/assets/tiles/chick-288.webp";
import panda160 from "@/assets/tiles/panda-160.webp";
import panda288 from "@/assets/tiles/panda-288.webp";
import puppy160 from "@/assets/tiles/puppy-160.webp";
import puppy288 from "@/assets/tiles/puppy-288.webp";
import rabbit160 from "@/assets/tiles/rabbit-160.webp";
import rabbit288 from "@/assets/tiles/rabbit-288.webp";
import type { Animal } from "./engine";

/** 배경 없는 전신 그림. 프로필·친구·도감처럼 작게 쓴다. */
export const animalImg: Record<Animal, string> = {
  puppy: puppyImg,
  cat: catImg,
  rabbit: rabbitImg,
  bear: bearImg,
  panda: pandaImg,
  chick: chickImg,
};

/** 크게 보이는 전신 그림. 게임 중 응원하는 동물과 결과 화면에 쓴다. */
export const bodyImg: Record<Animal, string> = {
  puppy: puppyBody,
  cat: catBody,
  rabbit: rabbitBody,
  bear: bearBody,
  panda: pandaBody,
  chick: chickBody,
};

/** 보드 블록 한 칸이 화면에서 차지하는 폭. */
export const TILE_SIZES = "(min-width: 900px) 100px, 14vw";

/** 보드 블록. 화면 배율에 맞는 크기를 골라 쓴다. */
export const tileImg: Record<Animal, { src: string; srcSet: string }> = {
  puppy: { src: puppy288, srcSet: `${puppy160} 160w, ${puppy288} 288w` },
  cat: { src: cat288, srcSet: `${cat160} 160w, ${cat288} 288w` },
  rabbit: { src: rabbit288, srcSet: `${rabbit160} 160w, ${rabbit288} 288w` },
  bear: { src: bear288, srcSet: `${bear160} 160w, ${bear288} 288w` },
  panda: { src: panda288, srcSet: `${panda160} 160w, ${panda288} 288w` },
  chick: { src: chick288, srcSet: `${chick160} 160w, ${chick288} 288w` },
};
