import { canVibrate, type PrefKey, usePref } from "./prefs";
import { unlockSound } from "./sound";

const LABEL: Record<PrefKey, string> = { sound: "소리", music: "음악", haptic: "진동" };
const ALL: PrefKey[] = ["sound", "music", "haptic"];

/** 소리·음악·진동을 켜고 끄는 줄. 진동은 되는 기기에서만 보인다. */
export function PrefSwitches({ only = ALL }: { only?: PrefKey[] }) {
  return (
    <div className="prefs">
      {only
        .filter((key) => key !== "haptic" || canVibrate)
        .map((key) => (
          <Switch key={key} name={key} />
        ))}
    </div>
  );
}

function Switch({ name }: { name: PrefKey }) {
  const [on, toggle] = usePref(name);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="pref"
      onClick={() => {
        toggle();
        unlockSound();
      }}
    >
      {LABEL[name]}
      <i aria-hidden="true" />
    </button>
  );
}
