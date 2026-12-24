import type { FormEvent } from "react";

/** 페이지를 새로 열지 않고 할 일만 한다. */
export const submit = (run: () => void) => (event: FormEvent) => {
  event.preventDefault();
  run();
};
