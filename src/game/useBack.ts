import { useEffect, useRef } from "react";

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
      latest.current();
    };
    hold();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      if (history.state?.screenLayer) history.back();
    };
  }, [open]);
}
