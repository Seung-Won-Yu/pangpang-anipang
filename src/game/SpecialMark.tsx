import type { Special } from "./engine";

/** 특수 블록이 무엇을 터뜨리는지 모양으로 알려 준다. */
export function SpecialMark({ special }: { special: Special }) {
  if (special === "none") return null;
  return (
    <span className={`mark ${special}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {special === "smile" && (
          <path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" />
        )}
        {special === "rainbow" && <circle cx="12" cy="12" r="6" />}
        {special === "claw" && (
          <path d="M12 2.5v6M12 8.5C6 8.5 4 13 6.5 19M12 8.5c6 0 8 4.5 5.5 10.5M12 8.5V18" />
        )}
        {special === "coin" && <path d="M12 6v12M6 12h12" />}
        {special === "time" && <path d="M12 6v6.5l4 2.5" />}
      </svg>
    </span>
  );
}
