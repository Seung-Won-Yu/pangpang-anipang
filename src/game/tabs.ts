import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import type { ArtName } from "./ArtIcon";
import type { LobbyRoute } from "./rules";

/** 온라인이 꺼져 있으면 친구와 길드가 없고 대전만 있다 */
export const SOCIAL_LABEL = isFirebaseConfigured ? "친구" : "대전";

/** 아래 탭 막대의 칸과 순서 */
export const tabs: { route: LobbyRoute; art: ArtName; label: string }[] = [
  { route: "shop", art: "bag", label: "상점" },
  { route: "collection", art: "book", label: "도감" },
  { route: "home", art: "home", label: "홈" },
  { route: "world", art: "world", label: "월드" },
  { route: "social", art: "friends", label: SOCIAL_LABEL },
];

/** 왼쪽 화면으로 가면 -1, 오른쪽이면 1. 탭에 없는 화면은 오른쪽에서 들어온다. */
export function tabSide(from: LobbyRoute, to: LobbyRoute) {
  const at = (route: LobbyRoute) => tabs.findIndex((tab) => tab.route === route);
  return at(to) >= 0 && at(to) < at(from) ? -1 : 1;
}
