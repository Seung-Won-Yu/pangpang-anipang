import { useEffect } from "react";

const BAR = { curtain: "#174a5d", body: "#a9dfcf", yard: "#2a383f", sign: "#d92b20" };
export type BarKind = keyof typeof BAR;

/** 휴대폰 상태 표시줄을 화면 맨 위와 같은 색으로 맞춘다. */
export function useBarColor(kind: BarKind) {
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[kind]);
  }, [kind]);
}
