import { useBarColor } from "./barColor";

/** 화면 뒤에 깔리는 것. 막은 기계 안쪽, body는 기계 몸통, yard는 문방구 앞 바닥이다. */
export function Scene({ kind = "curtain" }: { kind?: "curtain" | "body" | "yard" }) {
  useBarColor(kind);
  return <div className={`scene ${kind}`} aria-hidden="true" />;
}
