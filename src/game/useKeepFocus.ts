import { useEffect } from "react";

const gone = (node: Element) => !node.isConnected || node.matches(":disabled");

/**
 * 누른 단추가 사라지거나 잠기면 키보드 초점이 화면 맨 앞으로 튄다.
 * 그때 단추가 있던 가장 가까운 묶음으로 초점을 옮겨, 하던 자리에서 이어 가게 한다.
 */
export function useKeepFocus() {
  useEffect(() => {
    let path: HTMLElement[] = [];
    const remember = ({ target }: FocusEvent) => {
      path = [];
      for (let node = target as HTMLElement | null; node; node = node.parentElement) {
        path.push(node);
        if (node.matches("main, dialog")) return;
      }
      path = [];
    };
    const restore = () => {
      const focused = document.activeElement;
      if (
        !path.length ||
        !gone(path[0]) ||
        (focused && focused !== document.body && !gone(focused))
      )
        return;
      const near = path.find((node, i) => i > 0 && !gone(node));
      path = [];
      if (!near) return;
      if (near.tabIndex < 0) near.tabIndex = -1;
      near.focus({ preventScroll: true });
    };
    const watcher = new MutationObserver(restore);
    watcher.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["disabled"],
    });
    document.addEventListener("focusin", remember);
    return () => {
      watcher.disconnect();
      document.removeEventListener("focusin", remember);
    };
  }, []);
}
