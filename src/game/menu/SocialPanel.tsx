import { useEffect, useState } from "react";
import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import type { Rival, RivalLevel } from "@/lib/versus";
import { tileImg } from "../art";
import type { Animal } from "../engine";
import { Icon } from "../icons";
import { Item, Layout, Group, Meter, Stars } from "./parts";
import { submit } from "./submit";
import { formatNumber } from "../rules";
import type { Social } from "../useSocial";
import { doll } from "../wardrobe";

export function SocialPanel({
  social,
  rivals,
  currentUserId,
  mainCharacter,
  hearts,
  heartWait,
  onOpenShop,
  canStart,
  versusStarting,
  onNotify,
  onStartVersus,
}: {
  social: Social;
  /** 온라인이 꺼져 있을 때 겨루는 연습 상대 */
  rivals: Rival[];
  currentUserId: string;
  mainCharacter: Animal;
  hearts: number;
  heartWait: string | null;
  onOpenShop: () => void;
  canStart: boolean;
  versusStarting: boolean;
  onNotify: (text: string) => void;
  onStartVersus: (level?: RivalLevel) => void;
}) {
  const { code, friends, loading } = social;
  const [managing, setManaging] = useState("");
  // 온라인이 꺼져 있으면 아래 목록에 있는 상대를 보여 준다
  const rival =
    rivals.map((item) => item.opponent.animal).find((animal) => animal !== mainCharacter) ??
    (mainCharacter === "cat" ? "puppy" : "cat");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify("친구 코드를 복사했어요.");
    } catch {
      onNotify("복사하지 못했어요. 코드를 길게 눌러 복사해 주세요.");
    }
  };

  return (
    <Layout
      stage={
        <div className="versus-stage" aria-hidden="true">
          <img src={doll("body", mainCharacter)} alt="" draggable={false} />
          <strong>VS</strong>
          <img src={doll("body", rival)} alt="" draggable={false} />
        </div>
      }
    >
      {isFirebaseConfigured ? (
        <div className="group versus-entry-card">
          <div className="group-head">
            <h2>라이벌 대전</h2>
            <span>이기면 RP가 올라요</span>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onStartVersus()}
            disabled={!canStart || versusStarting}
          >
            {versusStarting ? "상대를 찾는 중" : hearts > 0 ? "대전 찾기" : "하트 없음"}
          </button>
        </div>
      ) : (
        <Group
          title="연습 상대"
          note={`하트 ${hearts}개${heartWait ? `, ${heartWait} 뒤 하나 더` : ""}`}
        >
          <p className="quiet">컴퓨터가 내 최근 점수에 맞춰 겨뤄요. 하트 하나를 써요.</p>
          {hearts <= 0 && (
            <button type="button" className="btn-primary" onClick={onOpenShop}>
              하트 채우기
            </button>
          )}
          <ul className="rows">
            {rivals.map(({ level, label, opponent, win }) => (
              <li className="row rival-row" key={level}>
                <span className="avatar">
                  <img {...tileImg[opponent.animal]} sizes="64px" alt="" draggable={false} />
                </span>
                <div className="row-text">
                  <strong>
                    {opponent.nickname}
                    <em>{label}</em>
                  </strong>
                  <small className="num">{formatNumber(opponent.scoreTarget)}점쯤 내요</small>
                  <small className="num rival-win">
                    이기면 <Stars value={win.stars} /> <span>RP {win.rp}</span>
                  </small>
                </div>
                <button
                  type="button"
                  className="btn-small"
                  onClick={() => onStartVersus(level)}
                  disabled={!canStart || versusStarting}
                  aria-label={`${opponent.nickname}, ${label} 상대와 대전`}
                >
                  대전
                </button>
              </li>
            ))}
          </ul>
        </Group>
      )}

      {isFirebaseConfigured && (
        <>
          <Group title="친구" note={loading ? "확인 중" : `${friends.length}명`}>
            <div className="my-code">
              <span>내 코드</span>
              <strong>{code || "······"}</strong>
              <button
                type="button"
                className="btn-small soft"
                onClick={() => void copy()}
                disabled={!code}
              >
                <Icon name="copy" size={18} />
                복사
              </button>
            </div>
            <form className="field-row" onSubmit={submit(social.invite)}>
              <input
                value={social.friendInput}
                maxLength={6}
                onChange={(event) => social.setFriendInput(event.target.value)}
                placeholder="친구 코드 6자리"
                aria-label="친구 코드"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
              <button type="submit" disabled={loading || social.friendInput.length !== 6}>
                추가
              </button>
            </form>
            {friends.length > 0 && (
              <ul className="rows">
                {friends.map((friend) => (
                  <li className="row friend-row" key={friend.id}>
                    <span className="avatar">
                      <img {...tileImg[friend.animal]} sizes="48px" alt="" draggable={false} />
                      {friend.isOnline && <i aria-label="접속 중" />}
                    </span>
                    <div className="row-text">
                      <strong>{friend.nickname}</strong>
                      <small className="num">최고 {formatNumber(friend.bestScore)}</small>
                    </div>
                    <button
                      type="button"
                      className="icon-quiet"
                      aria-label={`${friend.nickname} 관리`}
                      aria-expanded={managing === friend.id}
                      onClick={() => setManaging(managing === friend.id ? "" : friend.id)}
                    >
                      <Icon name="more" />
                    </button>
                    {managing === friend.id && (
                      <div className="friend-actions">
                        <button
                          type="button"
                          onClick={() => void social.report(friend.id)}
                          disabled={loading}
                        >
                          신고
                        </button>
                        <AskAgain
                          label="차단"
                          again="정말 차단"
                          disabled={loading}
                          onConfirm={() => void social.block(friend.id)}
                        />
                        <AskAgain
                          label="삭제"
                          again="정말 삭제"
                          disabled={loading}
                          onConfirm={() => void social.remove(friend.id)}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Group>

          <GuildGroup social={social} currentUserId={currentUserId} />
        </>
      )}
    </Layout>
  );
}

/** 되돌릴 수 없는 일은 한 번 더 눌러야 한다. 3초 안에 누르지 않으면 원래대로 돌아간다. */
function AskAgain({
  label,
  again,
  className = "",
  disabled,
  onConfirm,
}: {
  label: string;
  again: string;
  className?: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 3000);
    return () => window.clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      className={`${className} ${asking ? "asking" : ""}`}
      disabled={disabled}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
    >
      {asking ? again : label}
    </button>
  );
}

function GuildGroup({ social, currentUserId }: { social: Social; currentUserId: string }) {
  const { guild: state, loading } = social;
  const guild = state?.guild ?? null;
  const boss = state?.boss ?? guild?.boss ?? null;
  const canManageMembers = Boolean(guild && currentUserId && guild.ownerId === currentUserId);
  const bossProgress = boss
    ? Math.min(100, Math.round(((boss.hpMax - boss.hp) / boss.hpMax) * 100))
    : 0;

  if (!guild) {
    return (
      <Group title="길드" note="함께 주간 보스를 잡아요">
        <form className="field-row" onSubmit={submit(social.createGuild)}>
          <input
            value={social.guildName}
            maxLength={16}
            onChange={(event) => social.setGuildName(event.target.value)}
            placeholder="새 길드 이름"
            aria-label="새 길드 이름"
            autoComplete="off"
            enterKeyHint="done"
          />
          <button type="submit" disabled={loading || social.guildName.trim().length < 2}>
            만들기
          </button>
        </form>
        <form className="field-row" onSubmit={submit(social.joinGuild)}>
          <input
            value={social.guildId}
            maxLength={32}
            onChange={(event) => social.setGuildId(event.target.value)}
            placeholder="길드 ID"
            aria-label="길드 ID"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <button type="submit" disabled={loading || !social.guildId}>
            가입
          </button>
        </form>
      </Group>
    );
  }

  return (
    <Group title={guild.name} note={`레벨 ${guild.level} · ${guild.memberCount}명`}>
      <div className="my-code small">
        <span>길드 ID</span>
        <strong>{guild.id}</strong>
        <AskAgain
          className="btn-small soft"
          label="나가기"
          again="정말 나가기"
          disabled={loading}
          onConfirm={() => void social.leaveGuild()}
        />
      </div>
      <div className="row">
        <Item kind="crown" />
        <div className="row-text">
          <strong>레인보우 드래곤</strong>
          <Meter value={bossProgress / 100} label="보스 공격 진행" />
          <small className="num">
            이번 주 {formatNumber(guild.weeklyScore)} · 남은 HP {formatNumber(boss?.hp ?? 0)}
          </small>
        </div>
        <span className="num">{bossProgress}%</span>
      </div>
      <ul className="rows">
        {(state?.members ?? []).slice(0, 4).map((member) => (
          <li className="row" key={member.id}>
            <span className="avatar">
              <img {...tileImg[member.animal]} sizes="48px" alt="" draggable={false} />
            </span>
            <div className="row-text">
              <strong>{member.nickname}</strong>
              <small className="num">
                {member.role === "leader" ? "길드장" : "멤버"} · 기여{" "}
                {formatNumber(member.weeklyContribution)}
              </small>
            </div>
            {canManageMembers && member.id !== currentUserId && (
              <AskAgain
                className="btn-small soft"
                label="내보내기"
                again="정말 내보내기"
                disabled={loading}
                onConfirm={() => void social.kick(member.id)}
              />
            )}
          </li>
        ))}
      </ul>
    </Group>
  );
}
