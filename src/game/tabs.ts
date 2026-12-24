import type { ArtName } from "./ArtIcon";
import type { LobbyRoute } from "./rules";

/** 아래 탭 막대의 칸과 순서 */
export const tabs: { route: LobbyRoute; art: ArtName; label: string }[] = [
  { route: "shop", art: "bag", label: "상점" },
  { route: "collection", art: "book", label: "도감" },
  { route: "home", art: "home", label: "홈" },
  { route: "world", art: "world", label: "월드" },
  { route: "social", art: "friends", label: "친구" },
];

/** 왼쪽 화면으로 가면 -1, 오른쪽이면 1. 탭에 없는 화면은 오른쪽에서 들어온다. */
export function tabSide(from: LobbyRoute, to: LobbyRoute) {
  const at = (route: LobbyRoute) => tabs.findIndex((tab) => tab.route === route);
  return at(to) >= 0 && at(to) < at(from) ? -1 : 1;
}
