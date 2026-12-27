import { useState } from "react";
import { guideSeen, markGuideSeen } from "@/lib/device";
import { track } from "@/lib/online";
import { onboardingSteps } from "./rules";

/** 게임 방법 안내. 처음 온 사람은 안내가 끝나면 바로 한 판을 시작한다. */
export function useGuide(onFirstDone: () => void) {
  const [mode, setMode] = useState<"first" | "again" | null>(() => (guideSeen() ? null : "first"));
  const [step, setStep] = useState(0);

  const close = () => {
    track("tutorial_step", { step, action: "close" });
    markGuideSeen();
    setMode(null);
    setStep(0);
  };
  const go = (next: number) => {
    track("tutorial_step", { step: next, action: "view" });
    setStep(next);
  };

  return {
    open: mode !== null,
    show: () => setMode("again"),
    close,
    /** OnboardingModal에 그대로 넘기는 값 */
    modal: {
      step,
      first: mode === "first",
      onStepChange: go,
      onNext: () => {
        if (step < onboardingSteps.length - 1) return go(step + 1);
        close();
        if (mode === "first") onFirstDone();
      },
      onClose: close,
    },
  };
}
