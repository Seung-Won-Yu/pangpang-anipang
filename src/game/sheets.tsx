import type {
  LeaderboardAudience,
  LeaderboardEntry,
  LeaderboardScope,
  NotificationPreferences,
  NotificationTopic,
} from "@shared/api";
import type { PlayerProfile } from "@shared/player";
import type { SocialProvider } from "@/lib/online";
import { tileImg } from "./art";
import type { Animal } from "./engine";
import { Icon } from "./icons";
import { PrefSwitches } from "./PrefSwitches";
import {
  FEVER_CELLS,
  RESTORE_CODE_LENGTH,
  accountProviderLabels,
  formatNumber,
  onboardingSteps,
} from "./rules";
import { Sheet } from "./Sheet";
import { SpecialMark } from "./SpecialMark";
import { submit } from "./submit";
import { doll } from "./wardrobe";
import "./sheets.css";

const PROVIDERS: SocialProvider[] = ["google.com", "apple.com", "oidc.kakao"];
const TOPICS: [NotificationTopic, string][] = [
  ["heart_full", "하트"],
  ["friend_score", "친구"],
  ["daily_reminder", "출석"],
  ["season_ending", "시즌"],
];
const SCOPES: [LeaderboardScope, string][] = [
  ["today", "오늘"],
  ["weekly", "주간"],
  ["all", "전체"],
];
const AUDIENCES: [LeaderboardAudience, string][] = [
  ["global", "모두"],
  ["friends", "친구"],
];

/** 하나만 고르는 단추 줄 */
function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="ranking-tabs" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          type="button"
          key={key}
          className={`ranking-tab ${key === value ? "active" : ""}`}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function RankingModal({
  scores,
  status,
  online,
  scope,
  onScopeChange,
  audience,
  onAudienceChange,
  onClose,
}: {
  scores: LeaderboardEntry[];
  status: "loading" | "ready" | "failed";
  online: boolean;
  scope: LeaderboardScope;
  onScopeChange: (scope: LeaderboardScope) => void;
  audience: LeaderboardAudience;
  onAudienceChange: (audience: LeaderboardAudience) => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      title="랭킹"
      note={online ? "온라인 기록" : "이 기기에 남은 기록"}
      className="ranking-modal"
      onClose={onClose}
    >
      {online && (
        <Choices
          label="랭킹 대상"
          options={AUDIENCES}
          value={audience}
          onChange={onAudienceChange}
        />
      )}
      <Choices label="랭킹 범위" options={SCOPES} value={scope} onChange={onScopeChange} />
      <div className="leaderboard-box">
        {status === "loading" ? (
          <p className="leaderboard-empty" role="status">
            불러오고 있어요.
          </p>
        ) : status === "failed" ? (
          <p className="leaderboard-empty" role="status">
            랭킹을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.
          </p>
        ) : scores.length ? (
          <ol>
            {scores.map((entry, index) => (
              <li className={`leaderboard-row ${entry.mine ? "mine" : ""}`} key={index}>
                <span className="rank">{index + 1}</span>
                <span className="name">{entry.nickname}</span>
                <span className="combo">{entry.maxCombo}콤보</span>
                <strong>{formatNumber(entry.score)}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <div className="leaderboard-empty">
            <img src={doll("body", "puppy")} alt="" draggable={false} />
            <strong>
              {scope === "today" ? "오늘은 아직 기록이 없어요" : "아직 기록이 없어요"}
            </strong>
            <span>한 판만 해도 여기에 남아요</span>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function AccountModal({
  profile,
  online,
  message,
  busyProvider,
  busy,
  restoreCode,
  restoreInput,
  removeArmed,
  prefs,
  onLink,
  onToggleNotification,
  onCreateRestoreCode,
  onRestoreInputChange,
  onRestore,
  onExportData,
  onRemove,
  onClose,
}: {
  profile: PlayerProfile | null;
  online: boolean;
  message: string;
  busyProvider: SocialProvider | null;
  busy: boolean;
  restoreCode: string;
  restoreInput: string;
  removeArmed: boolean;
  /** 알림 설정. 아직 읽지 못했으면 null */
  prefs: NotificationPreferences | null;
  onLink: (provider: SocialProvider) => void;
  onToggleNotification: (topic?: NotificationTopic) => void;
  onCreateRestoreCode: () => void;
  onRestoreInputChange: (value: string) => void;
  onRestore: () => void;
  onExportData: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const linked = profile?.linkedProviders ?? [];
  const locked = !profile || busy;

  return (
    <Sheet
      title={online ? "계정과 설정" : "설정"}
      note={
        online
          ? linked.map((provider) => accountProviderLabels[provider]).join(", ")
          : "기록은 이 기기에만 남아요"
      }
      className="account-modal"
      onClose={onClose}
    >
      <div className="account-prefs">
        <PrefSwitches />
      </div>

      {online && (
        <>
          <div className="account-link-list">
            {PROVIDERS.map((provider) => {
              const isLinked = linked.includes(provider);
              return (
                <button
                  type="button"
                  key={provider}
                  className={`account-link-button ${isLinked ? "linked" : ""}`}
                  disabled={locked || isLinked}
                  onClick={() => onLink(provider)}
                >
                  <span>{accountProviderLabels[provider]}</span>
                  <strong>
                    {isLinked ? "이어짐" : busyProvider === provider ? "잇는 중" : "잇기"}
                  </strong>
                </button>
              );
            })}
          </div>

          {prefs && (
            <div className="account-notification-panel">
              <div className="account-notification-head">
                <strong>{prefs.enabled ? "알림 켜짐" : "알림 꺼짐"}</strong>
                <button type="button" onClick={() => onToggleNotification()}>
                  {prefs.enabled ? "끄기" : "켜기"}
                </button>
              </div>
              <div className="account-topic-row">
                {TOPICS.map(([topic, label]) => {
                  const active = prefs.topics.includes(topic);
                  return (
                    <button
                      type="button"
                      key={topic}
                      className={active ? "active" : ""}
                      aria-pressed={active}
                      onClick={() => onToggleNotification(topic)}
                      disabled={!prefs.enabled}
                    >
                      {active && <Icon name="check" size={16} />}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="account-restore-panel">
            <strong>{restoreCode || "다른 기기로 옮기기"}</strong>
            <button type="button" onClick={onCreateRestoreCode} disabled={locked}>
              코드 만들기
            </button>
            <form className="account-restore-input" onSubmit={submit(onRestore)}>
              <input
                value={restoreInput}
                maxLength={RESTORE_CODE_LENGTH}
                onChange={(event) => onRestoreInputChange(event.target.value)}
                placeholder={`${RESTORE_CODE_LENGTH}자리 코드`}
                aria-label="옮기기 코드"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
              <button
                type="submit"
                disabled={locked || restoreInput.length !== RESTORE_CODE_LENGTH}
              >
                옮겨 오기
              </button>
            </form>
          </div>

          <p className="account-note">
            소셜 계정을 이어 두는 것이 가장 안전해요. 코드는 쓰던 기기에서 만들고 하루 안에 새
            기기에 넣으세요.
          </p>
        </>
      )}
      <button type="button" className="btn-secondary" onClick={onExportData} disabled={locked}>
        기록 내려받기
      </button>
      <button
        type="button"
        className={`account-danger-button ${removeArmed ? "armed" : ""}`}
        onClick={onRemove}
        disabled={locked}
      >
        {removeArmed ? "정말 지우기" : online ? "계정 지우기" : "기록 지우고 새로 시작"}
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

      <div className="onboarding-dots" role="group" aria-label="게임 방법 단계">
        {onboardingSteps.map((item, index) => (
          <button
            type="button"
            key={item.title}
            aria-current={index === step ? "step" : undefined}
            className={index === step ? "active" : ""}
            onClick={() => onStepChange(index)}
            aria-label={`${index + 1}단계 보기`}
          />
        ))}
      </div>

      <div className="onboarding-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onStepChange(Math.max(0, step - 1))}
          disabled={step === 0}
        >
          이전
        </button>
        <button type="button" className="btn-primary" onClick={onNext}>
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
