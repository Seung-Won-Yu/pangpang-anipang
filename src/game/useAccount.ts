import { useEffect, useState } from "react";
import type { NotificationPreferences, NotificationTopic } from "@shared/api";
import { call, type SocialProvider } from "@/lib/online";
import { RESTORE_CODE_LENGTH, accountProviderLabels, codeOnly } from "./rules";
import type { PlayerStore } from "./usePlayer";

/** 계정 창의 상태와 할 일. */
export function useAccount(store: PlayerStore, onRemoved: () => void) {
  const { online, player } = store;
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreCode, setRestoreCode] = useState("");
  const [restoreInput, setRestoreInput] = useState("");
  const [removeArmed, setRemoveArmed] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    if (!open || !online) return;
    let cancelled = false;
    void call("getNotifications", {}).then(
      (next) => !cancelled && setPrefs(next),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [open, online]);

  const close = () => {
    setOpen(false);
    setMessage("");
    setRestoreCode("");
    setRestoreInput("");
    setRemoveArmed(false);
  };

  /** 끝나면 job이 돌려준 말로 알린다. 하는 동안 다른 단추는 잠근다. */
  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await job());
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const link = async (provider: SocialProvider) => {
    setBusyProvider(provider);
    await run(async () => {
      await store.link(provider);
      return `${accountProviderLabels[provider]} 계정을 이었어요.`;
    });
    setBusyProvider(null);
  };

  const toggleNotification = async (topic?: NotificationTopic) => {
    if (!prefs) return;
    const topics = new Set(prefs.topics);
    if (topic && !topics.delete(topic)) topics.add(topic);
    const next = { enabled: topic ? prefs.enabled : !prefs.enabled, topics: [...topics] };
    setPrefs(next);
    try {
      setPrefs(await call("updateNotifications", next));
      setMessage("알림 설정을 저장했어요.");
    } catch (error) {
      setPrefs(prefs);
      setMessage((error as Error).message);
    }
  };

  const exportData = () =>
    run(async () => {
      const data = await store.exportData();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `mallang-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      // 내려받기가 시작된 다음에 놓아준다
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return "기록 파일을 내려받았어요.";
    });

  const remove = () => {
    if (!removeArmed) {
      setRemoveArmed(true);
      setMessage("별, 레벨, 인형, 최고 기록이 모두 지워져요. 지우려면 한 번 더 눌러 주세요.");
      return;
    }
    void run(async () => {
      await store.remove();
      close();
      onRemoved();
      return "";
    });
  };

  return {
    open,
    show: () => setOpen(true),
    close,
    /** AccountModal에 그대로 넘기는 값 */
    modal: {
      profile: player?.profile ?? null,
      online,
      message,
      busyProvider,
      busy,
      restoreCode,
      restoreInput,
      removeArmed,
      prefs,
      onLink: (provider: SocialProvider) => void link(provider),
      onToggleNotification: (topic?: NotificationTopic) => void toggleNotification(topic),
      onCreateRestoreCode: () =>
        void run(async () => {
          setRestoreCode((await call("createRestoreCode", {})).code);
          return "하루 안에 새 기기에 넣어 주세요. 쓰고 나면 이 기기에서는 기록이 옮겨 가요.";
        }),
      onRestoreInputChange: (value: string) =>
        setRestoreInput(codeOnly(value, RESTORE_CODE_LENGTH)),
      onRestore: () =>
        void run(async () => {
          await store.restore(restoreInput);
          setRestoreInput("");
          setRestoreCode("");
          return "기록을 이 기기로 옮겼어요.";
        }),
      onExportData: () => void exportData(),
      onRemove: remove,
      onClose: close,
    },
  };
}
