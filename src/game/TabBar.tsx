import { Art } from "./ArtIcon";
import type { LobbyRoute } from "./rules";
import { tabs } from "./tabs";
import "./tabbar.css";

/** 로비와 메뉴 화면 아래에 늘 붙어 있는 다섯 칸. 지금 화면의 칸이 솟는다. */
export function TabBar({
  current,
  alerts,
  onOpen,
}: {
  current: LobbyRoute;
  /** 받을 보상이 있는 화면 */
  alerts: Partial<Record<LobbyRoute, boolean>>;
  onOpen: (route: LobbyRoute) => void;
}) {
  return (
    <nav className="menu tabs" aria-label="메뉴">
      {tabs.map(({ route, art, label }) => (
        <button
          type="button"
          key={route}
          data-opens={route}
          aria-current={route === current ? "page" : undefined}
          onClick={() => route !== current && onOpen(route)}
        >
          <Art name={art} />
          <span>{label}</span>
          {alerts[route] && route !== current && (
            <i className="dot" role="img" aria-label="받을 보상 있음" />
          )}
        </button>
      ))}
    </nav>
  );
}
