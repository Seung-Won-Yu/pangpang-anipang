import { useEffect, useRef } from "react";

/** 닫은 화면의 칸을 스스로 빼는 중. 곧바로 열린 다음 화면이 이것을 뒤로 가기로 알면 안 된다. */
let dropping = false;

const drop = () => {
  dropping = true;
  window.addEventListener("popstate", () => setTimeout(() => (dropping = false)), { once: true });
  history.back();
};

// 새로고침하면 열려 있던 화면은 닫히고 칸만 남는다. 남겨 두면 첫 뒤로 가기가 헛돈다
if (history.state?.screenLayer) drop();

/**
 * 휴대폰의 뒤로 가기가 게임을 통째로 닫지 않고, 열려 있는 화면을 하나씩 닫게 한다.
 * open인 동안 방문 기록에 한 칸을 더 두고, 그 칸에서 빠져나오면 onBack을 부른다.
 */
export function useBack(open: boolean, onBack: () => void) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!open) return;
    const hold = () => {
      if (!history.state?.screenLayer) history.pushState({ screenLayer: true }, "");
    };
    const pop = () => {
      hold();
      if (!dropping) latest.current();
    };
    hold();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      if (history.state?.screenLayer) drop();
    };
  }, [open]);
}
