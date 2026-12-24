import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import type { LeaderboardAudience, LeaderboardEntry, LeaderboardScope } from "@/lib/leaderboard";
import type { NotificationPreferences, NotificationTopic } from "@/lib/notifications";
import type { AccountProviderKey, AuthProviderId, PlayerProfile } from "@/lib/player";
import { tileImg } from "./art";
import { SpecialMark } from "./Board";
import type { Animal } from "./engine";
import { FEVER_CELLS, accountProviderLabels, formatNumber, onboardingSteps } from "./rules";
import { Sheet } from "./Sheet";
import { Icon } from "./icons";
import { PrefSwitches } from "./PrefSwitches";
import { doll } from "./wardrobe";
import "./sheets.css";

const accountLinkOptions: { key: AccountProviderKey; providerId: AuthProviderId; label: string }[] =
  [
    { key: "google", providerId: "google.com", label: "Google" },
    { key: "apple", providerId: "apple.com", label: "Apple" },
    { key: "kakao", providerId: "oidc.kakao", label: "Kakao" },
  ];

function Leaderboard({
  scores,
  loading,
  scope,
}: {
  scores: LeaderboardEntry[];
  loading: boolean;
  scope: LeaderboardScope;
}) {
  const topScores = scores.slice(0, 20);
  return (
    <div className="leaderboard-box">
      {loading && !topScores.length ? (
        <div className="leaderboard-empty" role="status">
          불러오는 중…
        </div>
      ) : topScores.length ? (
        <div>
          {topScores.map((entry, index) => (
            <div className="leaderboard-row" key={`${entry.id ?? entry.nickname}-${index}`}>
              <span className="rank">{index + 1}</span>
              <span className="name">{entry.nickname}</span>
              <span className="combo">x{entry.maxCombo}</span>
              <strong>{formatNumber(entry.score)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="leaderboard-empty">
          <img src={doll("body", "puppy")} alt="" draggable={false} />
          <strong>{scope === "today" ? "오늘은 아직 기록이 없어요" : "아직 기록이 없어요"}</strong>
          <span>한 판만 해도 여기에 남아요</span>
        </div>
      )}
    </div>
  );
}

export function RankingModal({
  leaderboards,
  scope,
  onScopeChange,
  audience,
  onAudienceChange,
  loading,
  online,
  onClose,
}: {
  leaderboards: Record<LeaderboardScope, LeaderboardEntry[]>;
  scope: LeaderboardScope;
  onScopeChange: (scope: LeaderboardScope) => void;
  audience: LeaderboardAudience;
  onAudienceChange: (audience: LeaderboardAudience) => void;
  loading: boolean;
  online: boolean;
  onClose: () => void;
}) {
  const scores = leaderboards[scope];
  return (
    <Sheet
      title="랭킹"
      note={online ? "온라인 기록" : "이 기기에 남은 기록"}
      className="ranking-modal"
      onClose={onClose}
    >
      {isFirebaseConfigured && (
        <div className="ranking-tabs audience-tabs" role="group" aria-label="랭킹 대상">
          <button
            className={`ranking-tab ${audience === "global" ? "active" : ""}`}
            aria-pressed={audience === "global"}
            onClick={() => onAudienceChange("global")}
          >
            모두
          </button>
          <button
            className={`ranking-tab ${audience === "friends" ? "active" : ""}`}
            aria-pressed={audience === "friends"}
            onClick={() => onAudienceChange("friends")}
          >
            친구
          </button>
        </div>
      )}
      <div className="ranking-tabs" role="group" aria-label="랭킹 범위">
        <button
          className={`ranking-tab ${scope === "today" ? "active" : ""}`}
          aria-pressed={scope === "today"}
          onClick={() => onScopeChange("today")}
        >
          오늘
        </button>
        <button
          className={`ranking-tab ${scope === "weekly" ? "active" : ""}`}
          aria-pressed={scope === "weekly"}
          onClick={() => onScopeChange("weekly")}
        >
          주간
        </button>
        <button
          className={`ranking-tab ${scope === "all" ? "active" : ""}`}
          aria-pressed={scope === "all"}
          onClick={() => onScopeChange("all")}
        >
          전체
        </button>
      </div>
      <Leaderboard scores={scores} loading={loading} scope={scope} />
    </Sheet>
  );
}

export function AccountModal({
  player,
  message,
  busyProvider,
  restoreBusy,
  restoreCode,
  restoreInput,
  deleteArmed,
  notificationPrefs,
  onLink,
  onCopyId,
  onToggleNotification,
  onCreateRestoreCode,
  onRestoreInputChange,
  onRestoreProfile,
  onExportData,
  onDeleteAccount,
  onClose,
}: {
  player: PlayerProfile | null;
  message: string;
  busyProvider: AccountProviderKey | null;
  restoreBusy: boolean;
  restoreCode: string;
  restoreInput: string;
  deleteArmed: boolean;
  notificationPrefs: NotificationPreferences | null;
  onLink: (provider: AccountProviderKey) => void;
  onCopyId: () => void;
  onToggleNotification: (topic?: NotificationTopic) => void;
  onCreateRestoreCode: () => void;
  onRestoreInputChange: (value: string) => void;
  onRestoreProfile: () => void;
  onExportData: () => void;
  onDeleteAccount: () => void;
  onClose: () => void;
}) {
  const linked = new Set(player?.linkedProviders ?? ["anonymous"]);
  const providerSummary = player
    ? (player.linkedProviders || ["anonymous"])
        .map((provider) => accountProviderLabels[provider])
        .filter(Boolean)
        .join(" · ")
    : "준비 중";
  const prefs = notificationPrefs ?? { pushEnabled: true, topics: [] };
  const notificationTopics: { topic: NotificationTopic; label: string }[] = [
    { topic: "heart_full", label: "하트" },
    { topic: "friend_score", label: "친구" },
    { topic: "daily_reminder", label: "출석" },
    { topic: "season_ending", label: "시즌" },
  ];

  return (
    <Sheet
      title={isFirebaseConfigured ? "계정과 설정" : "설정"}
      note={isFirebaseConfigured ? providerSummary : "기록은 이 기기에만 남아요"}
      className="account-modal"
      onClose={onClose}
    >
      {isFirebaseConfigured && (
        <div className="account-summary">
          <span>내 ID</span>
          <button type="button" onClick={onCopyId} disabled={!player} aria-label="내 ID 복사">
            <Icon name="copy" size={18} />
            {player ? player.uid.slice(-10).toUpperCase() : "준비 중"}
          </button>
        </div>
      )}

      <div className="account-prefs">
        <PrefSwitches />
      </div>

      {isFirebaseConfigured && (
        <>
          <div className="account-link-list">
            {accountLinkOptions.map((option) => {
              const isLinked = linked.has(option.providerId);
              return (
                <button
                  type="button"
                  key={option.key}
                  className={`account-link-button ${isLinked ? "linked" : ""}`}
                  disabled={!player || busyProvider !== null || isLinked}
                  onClick={() => onLink(option.key)}
                >
                  <span>{option.label}</span>
                  <strong>
                    {isLinked ? "연결됨" : busyProvider === option.key ? "연결 중" : "연동"}
                  </strong>
                </button>
              );
            })}
          </div>

          <div className="account-notification-panel">
            <div className="account-notification-head">
              <div>
                <strong>{prefs.pushEnabled ? "알림 켜짐" : "알림 꺼짐"}</strong>
              </div>
              <button type="button" onClick={() => onToggleNotification()} disabled={!player}>
                {prefs.pushEnabled ? "끄기" : "켜기"}
              </button>
            </div>
            <div className="account-topic-row">
              {notificationTopics.map((item) => {
                const active = prefs.topics.includes(item.topic);
                return (
                  <button
                    type="button"
                    key={item.topic}
                    className={active ? "active" : ""}
                    aria-pressed={active}
                    onClick={() => onToggleNotification(item.topic)}
                    disabled={!player || !prefs.pushEnabled}
                  >
                    {active && <Icon name="check" size={16} />}
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="account-restore-panel">
            <div>
              <strong>{restoreCode || "다른 기기 복원"}</strong>
            </div>
            <button type="button" onClick={onCreateRestoreCode} disabled={!player || restoreBusy}>
              {restoreBusy && !restoreInput ? "처리 중" : "코드 만들기"}
            </button>
            <div className="account-restore-input">
              <input
                value={restoreInput}
                maxLength={6}
                onChange={(event) => onRestoreInputChange(event.target.value)}
                placeholder="6자리 코드"
                aria-label="복원 코드"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
              <button
                type="button"
                onClick={onRestoreProfile}
                disabled={!player || restoreBusy || restoreInput.length !== 6}
              >
                복원
              </button>
            </div>
          </div>

          <p className="account-note">
            소셜 계정 연동이 가장 안전해요. 복원 코드는 기존 기기에서 만들고 10분 안에 새 기기에서
            입력하세요.
          </p>
        </>
      )}
      <button
        type="button"
        className="btn-secondary account-export-button"
        onClick={onExportData}
        disabled={!player || busyProvider !== null || restoreBusy}
      >
        {isFirebaseConfigured ? "계정 데이터 내보내기" : "기록 내려받기"}
      </button>
      <button
        type="button"
        className={`account-danger-button ${deleteArmed ? "armed" : ""}`}
        onClick={onDeleteAccount}
        disabled={!player || busyProvider !== null || restoreBusy}
      >
        {deleteArmed ? "정말 삭제" : isFirebaseConfigured ? "계정 삭제" : "기록 지우고 새로 시작"}
      </button>
      <p className="account-message" role="status">
        {message}
      </p>
    </Sheet>
  );
}

export function OnboardingModal({
  step,
  first,
  onStepChange,
  onNext,
  onClose,
}: {
  step: number;
  /** 처음 온 사람이면 안내가 끝나고 바로 한 판을 시작한다 */
  first: boolean;
  onStepChange: (step: number) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const current = onboardingSteps[step];
  const isLast = step === onboardingSteps.length - 1;

  return (
    <Sheet
      title="게임 방법"
      note={`${step + 1} / ${onboardingSteps.length}`}
      className="onboarding-card"
      closeText={first ? "건너뛰기" : undefined}
      onClose={onClose}
    >
      <OnboardingVisual step={step} />

      <div className="onboarding-copy">
        <h2>{current.title}</h2>
        <p>{current.detail}</p>
        <div className="onboarding-tips">
          {current.tips.map((tip) => (
            <span key={tip}>{tip}</span>
          ))}
        </div>
      </div>

      <div className="onboarding-dots" aria-label="게임 방법 단계">
        {onboardingSteps.map((item, index) => (
          <button
            key={item.title}
            className={index === step ? "active" : ""}
            onClick={() => onStepChange(index)}
            aria-label={`${index + 1}단계 보기`}
          />
        ))}
      </div>

      <div className="onboarding-actions">
        <button
          className="btn-secondary"
          onClick={() => onStepChange(Math.max(0, step - 1))}
          disabled={step === 0}
        >
          이전
        </button>
        <button className="btn-primary" onClick={onNext}>
          {!isLast ? "다음" : first ? "한 판 해 보기" : "닫기"}
        </button>
      </div>
    </Sheet>
  );
}

function OnboardingVisual({ step }: { step: number }) {
  if (step === 0) {
    const animals: Animal[] = [
      "cat",
      "puppy",
      "bear",
      "rabbit",
      "puppy",
      "panda",
      "chick",
      "puppy",
      "cat",
    ];
    return (
      <div className="onboarding-visual">
        <div className="onboarding-board">
          {animals.map((animal, index) => (
            <div className={index === 4 || index === 7 ? "moving" : ""} key={`${animal}-${index}`}>
              <img {...tileImg[animal]} sizes="48px" alt="" draggable={false} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <div className="onboarding-visual">
        <ul className="fever-demo">
          {(
            [
              [3, ["half"], "피버 반 칸"],
              [4, ["on", "on"], "피버 두 칸"],
            ] as const
          ).map(([count, pips, text]) => (
            <li key={count}>
              <span className="fever-demo-row">
                {Array.from({ length: count }, (_, i) => (
                  <img key={i} {...tileImg.bear} sizes="40px" alt="" draggable={false} />
                ))}
              </span>
              <span className="pips">
                {Array.from({ length: FEVER_CELLS }, (_, i) => (
                  <i key={i} className={pips[i] ?? ""} />
                ))}
              </span>
              <b>{text}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="onboarding-visual">
      <div className="special-demo">
        {(
          [
            ["cat", "smile", "웃는 인형", "둘레 8칸", "0 1 2 3"],
            ["panda", "rainbow", "캡슐", "같은 동물 모두", "0 1 2 3 4"],
            ["bear", "claw", "집게", "세로줄과 맨 아랫줄", "0 1 2 7 12"],
          ] as const
        ).map(([animal, special, label, effect, shape]) => (
          <div key={special}>
            <svg className="shape" viewBox="0 0 50 30" aria-hidden="true">
              {shape.split(" ").map((spot) => (
                <circle
                  key={spot}
                  cx={
                    (Number(spot) % 5) * 10 +
                    (special === "claw" ? 15 : special === "smile" ? 10 : 5)
                  }
                  cy={special === "claw" ? Math.floor(Number(spot) / 5) * 10 + 5 : 15}
                  r="4"
                />
              ))}
            </svg>
            <div className={`tile-body lit ${special}`}>
              <span className={`mark-ring ${special}`} />
              <img {...tileImg[animal]} sizes="72px" alt="" draggable={false} />
              <SpecialMark special={special} />
            </div>
            <strong>{label}</strong>
            <small>{effect}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
