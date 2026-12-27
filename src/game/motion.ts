/** 움직임을 줄여 달라고 한 사람인지. 스타일에서 줄이지 못하는 움직임에 쓴다. */
export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
