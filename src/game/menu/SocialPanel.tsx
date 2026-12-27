import { useEffect, useMemo, useState } from "react";
import type { Player } from "@shared/records";
import { rivalsFor, type RivalLevel } from "@shared/versus";
import { isOnline } from "@/lib/firebaseConfig";
import { tileImg } from "../art";
import { useHeartWait } from "../clock";
import { Icon } from "../icons";
import { FRIEND_CODE_LENGTH, formatNumber } from "../rules";
import type { Social } from "../useSocial";
import { doll } from "../wardrobe";
import { Group, Item, Layout, Meter, Stars } from "./parts";
import { submit } from "../submit";

export function SocialPanel({
  player,
  social,
  hearts,
  canStart,
  onOpenShop,
  onNotify,
  onStartVersus,
}: {
  player: Player;
  social: Social;
  hearts: number;
  canStart: boolean;
  onOpenShop: () => void;
  onNotify: (text: string) => void;
  onStartVersus: (level?: RivalLevel) => void;
}) {
  const { code, friends, blocked, loading } = social;
  const { profile, records } = player;
  const { mainCharacter } = profile;
  const online = isOnline(profile);
  const heartWait = useHeartWait(profile);
  const [managing, setManaging] = useState("");
  /** 기기에 저장하는 판에서 겨루는 연습 상대 */
  const rivals = useMemo(() => rivalsFor(profile, records.recent), [profile, records.recent]);
  const facing =
    rivals.map(({ animal }) => animal).find((animal) => animal !== mainCharacter) ??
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
          <img src={doll("body", facing)} alt="" draggable={false} />
        </div>
      }
    >
      {online ? (
        <div className="group">
          <div className="group-head">
            <h2>라이벌 대전</h2>
            <span>이기면 RP가 올라요</span>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => (hearts > 0 ? onStartVersus() : onOpenShop())}
            disabled={hearts > 0 && !canStart}
          >
            {hearts > 0 ? "대전 찾기" : "하트 채우기"}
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
            {rivals.map(({ level, label, nickname, animal, score, win }) => (
              <li className="row rival-row" key={level}>
                <span className="avatar">
                  <img {...tileImg[animal]} sizes="64px" alt="" draggable={false} />
                </span>
                <div className="row-text">
                  <strong>
                    {nickname}
                    <em>{label}</em>
                  </strong>
                  <small className="num">{formatNumber(score)}점쯤 내요</small>
                  <small className="num rival-win">
                    이기면 <Stars value={win.stars} /> <span>RP {win.rp}</span>
                  </small>
                </div>
                <button
                  type="button"
                  className="btn-small"
                  onClick={() => onStartVersus(level)}
                  disabled={!canStart}
                  aria-label={`${nickname}, ${label} 상대와 대전`}
                >
                  대전
                </button>
              </li>
            ))}
          </ul>
        </Group>
      )}

      {online && (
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
                maxLength={FRIEND_CODE_LENGTH}
                onChange={(event) => social.setFriendInput(event.target.value)}
                placeholder="친구 코드 6자리"
                aria-label="친구 코드"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
              <button
                type="submit"
                disabled={loading || social.friendInput.length !== FRIEND_CODE_LENGTH}
              >
                추가
              </button>
            </form>
            {friends.length > 0 && (
              <ul className="rows">
                {friends.map((friend) => (
                  <li className="row" key={friend.id}>
                    <span className="avatar">
                      <img {...tileImg[friend.animal]} sizes="48px" alt="" draggable={false} />
                      {friend.online && <i role="img" aria-label="접속 중" />}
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
            {blocked.length > 0 && (
              <details className="blocked">
                <summary>차단한 사람 {blocked.length}명</summary>
                <ul className="rows">
                  {blocked.map(({ id, nickname }) => (
                    <li className="row" key={id}>
                      <div className="row-text">
                        <strong>{nickname}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn-small soft"
                        onClick={() => void social.unblock(id)}
                        disabled={loading}
                      >
                        차단 풀기
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Group>

          <GuildGroup social={social} myId={profile.uid} />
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

function GuildGroup({ social, myId }: { social: Social; myId: string }) {
  const { guild, loading } = social;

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

  const { boss, members } = guild;
  const hit = Math.min(100, Math.round(((boss.hpMax - boss.hp) / boss.hpMax) * 100));

  return (
    <Group title={guild.name} note={`레벨 ${guild.level}, ${members.length}명`}>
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
          <Meter value={hit / 100} label="보스 공격 진행" />
          <small className="num">
            이번 주 {formatNumber(guild.weeklyScore)} · 남은 HP {formatNumber(boss.hp)}
          </small>
        </div>
        <span className="num">{hit}%</span>
      </div>
      <ul className="rows">
        {members.map((member) => (
          <li className="row" key={member.id}>
            <span className="avatar">
              <img {...tileImg[member.animal]} sizes="48px" alt="" draggable={false} />
            </span>
            <div className="row-text">
              <strong>{member.nickname}</strong>
              <small className="num">
                {member.leader ? "길드장" : "멤버"} · 기여 {formatNumber(member.weekly)}
              </small>
            </div>
            {guild.leading && member.id !== myId && (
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
