import { useEffect, useState } from "react";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
  type NotificationTopic,
} from "@/lib/notifications";
import {
  createRestoreCode,
  deletePlayerAccount,
  exportPlayerData,
  linkPlayerAccount,
  restorePlayerProfile,
  type AccountProviderKey,
  type PlayerProfile,
} from "@/lib/player";
import { accountProviderLabels, codeOnly } from "./rules";

const NO_PREFS: NotificationPreferences = { pushEnabled: true, topics: [] };

/** 계정 창의 상태와 할 일. 프로필이 통째로 바뀌는 일은 받은 함수로 게임에 알린다. */
export function useAccount({
  player,
  saveName,
  onLinked,
  onRestored,
  onDeleted,
}: {
  player: PlayerProfile | null;
  /** 입력 중인 이름을 저장하고 돌려준다 */
  saveName: () => string;
  onLinked: (profile: PlayerProfile) => void;
  onRestored: (profile: PlayerProfile) => void;
  onDeleted: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busyProvider, setBusyProvider] = useState<AccountProviderKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreCode, setRestoreCode] = useState("");
  const [restoreInput, setRestoreInput] = useState("");
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    if (!player || !open) return;
    let cancelled = false;
    void getNotificationPreferences(player)
      .catch(() => NO_PREFS)
      .then((next) => {
        if (!cancelled) setPrefs(next);
      });
    return () => {
      cancelled = true;
    };
  }, [open, player]);

  const close = () => {
    setOpen(false);
    setMessage("");
    setDeleteArmed(false);
  };

  /** 끝나면 job이 돌려준 말로 알린다. 하는 동안 다른 단추는 잠근다. */
  const run = async (job: (player: PlayerProfile) => Promise<string>, failed: string) => {
    if (!player) {
      setMessage("기록을 불러오고 있어요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      setMessage(await job(player));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : failed);
    } finally {
      setBusy(false);
    }
  };

  const link = async (provider: AccountProviderKey) => {
    setBusyProvider(provider);
    await run(async (me) => {
      const linked = await linkPlayerAccount({ ...me, nickname: saveName() }, provider);
      onLinked(linked);
      return `${accountProviderLabels[linked.authProvider]} 계정으로 연결됐어요.`;
    }, "계정 연동에 실패했어요.");
    setBusyProvider(null);
  };

  const copyId = async () => {
    if (!player) return;
    try {
      await navigator.clipboard.writeText(player.uid);
      setMessage("유저 ID를 복사했어요.");
    } catch {
      setMessage(player.uid);
    }
  };

  const toggleNotification = async (topic?: NotificationTopic) => {
    if (!player) return;
    const current = prefs ?? NO_PREFS;
    const topics = new Set(current.topics);
    if (topic && !topics.delete(topic)) topics.add(topic);
    const next = {
      pushEnabled: topic ? current.pushEnabled : !current.pushEnabled,
      topics: [...topics],
    };
    setPrefs(next);
    try {
      setPrefs(await updateNotificationPreferences(player, next));
      setMessage("알림 설정을 저장했어요.");
    } catch (error) {
      setPrefs(current);
      setMessage(error instanceof Error ? error.message : "알림 설정 저장에 실패했어요.");
    }
  };

  const restore = () => {
    const code = codeOnly(restoreInput);
    if (code.length !== 6) {
      setMessage("6자리 복원 코드를 입력해주세요.");
      return;
    }
    void run(async (me) => {
      onRestored(await restorePlayerProfile(me, code));
      setRestoreInput("");
      setRestoreCode("");
      return "프로필을 이 기기에 복원했어요.";
    }, "프로필 복원에 실패했어요.");
  };

  const exportData = () =>
    run(async (me) => {
      const data = await exportPlayerData(me);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `mallang-player-${me.uid.slice(-8)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      return "기록 파일을 내려받았어요.";
    }, "기록 파일을 만들지 못했어요.");

  const remove = () => {
    if (!deleteArmed) {
      setDeleteArmed(true);
      setMessage("별, 레벨, 인형, 최고 기록이 모두 지워져요. 지우려면 한 번 더 눌러 주세요.");
      return;
    }
    void run(async (me) => {
      await deletePlayerAccount(me);
      close();
      setRestoreCode("");
      setRestoreInput("");
      await onDeleted();
      return "";
    }, "계정 삭제에 실패했어요.");
  };

  return {
    open,
    show: () => setOpen(true),
    close,
    /** AccountModal에 그대로 넘기는 값 */
    modal: {
      message,
      busyProvider,
      restoreBusy: busy,
      restoreCode,
      restoreInput,
      deleteArmed,
      notificationPrefs: prefs,
      onLink: (provider: AccountProviderKey) => void link(provider),
      onCopyId: () => void copyId(),
      onToggleNotification: (topic?: NotificationTopic) => void toggleNotification(topic),
      onCreateRestoreCode: () =>
        void run(async (me) => {
          setRestoreCode((await createRestoreCode(me)).code);
          return "복원 코드는 10분 동안 사용할 수 있어요.";
        }, "복원 코드를 만들지 못했어요."),
      onRestoreInputChange: (value: string) => setRestoreInput(codeOnly(value)),
      onRestoreProfile: restore,
      onExportData: () => void exportData(),
      onDeleteAccount: remove,
      onClose: close,
    },
  };
}
