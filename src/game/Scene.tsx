import { useBarColor } from "./barColor";

/** 화면 뒤에 깔리는 것. 막은 기계 안쪽, yard는 펠트로 만든 놀이 매트다. */
export function Scene({ kind = "curtain" }: { kind?: "curtain" | "yard" }) {
  useBarColor(kind);
  return <div className={`scene ${kind}`} aria-hidden="true" />;
}
