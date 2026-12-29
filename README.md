<p align="center">
  <img src="docs/images/lobby.webp" alt="말랑 로비. 봉제 인형이 가득 쌓인 뽑기 기계 앞에 파란 강아지가 앉아 있다" width="880" />
</p>

<h1 align="center">말랑</h1>

<p align="center">
  봉제 인형을 60초 동안 맞춰 뽑는 퍼즐 게임<br />
  <a href="https://seung-won-yu.github.io/pangpang-anipang/"><strong>지금 해 보기</strong></a>
</p>

<p align="center">
  <img src="docs/images/play.webp" alt="인형을 밀어 셋씩 잇는 60초 판" width="23%" />
  <img src="docs/images/result.webp" alt="한 판이 끝난 결과 화면" width="23%" />
  <img src="docs/images/dolls.webp" alt="뽑은 인형을 모으는 도감" width="23%" />
  <img src="docs/images/world.webp" alt="기계마다 규칙이 다른 월드 지도" width="23%" />
</p>

설치도 로그인도 없이 휴대폰과 PC 브라우저에서 바로 합니다. 기록은 플레이한 기기에 저장됩니다.

## 어떻게 노나

인형을 옆 칸으로 밀어 같은 동물을 셋 이상 이으면 뽑힙니다. 보드를 두른 전구 60개가 1초에 하나씩 꺼지고, 다 꺼지면 판이 끝납니다. 다른 인형이 떨어지는 동안에도 계속 밀 수 있습니다.

**길게 이을 곳을 찾는 쪽이 이깁니다.** 셋을 이으면 피버가 반 칸, 넷 이상이면 두 칸 찹니다. 다섯 칸이 차면 피버가 켜져 점수가 두 배가 됩니다.

| 이은 모양   | 생기는 인형 | 하는 일                     |
| ----------- | ----------- | --------------------------- |
| 한 줄로 4개 | 웃는 인형   | 둘레를 뽑는다               |
| 한 줄로 5개 | 캡슐        | 한 동물을 모두 뽑는다       |
| 꺾어서 5개  | 집게        | 세로줄과 맨 아랫줄을 훑는다 |

이 인형끼리 맞바꾸면 합쳐져 더 크게 터지고, 끝까지 남겨 두면 마지막에 한꺼번에 터지며 점수를 더합니다.

## 무엇이 있나

- **60초 판** 하트 없이 계속합니다. 내 최고 기록의 같은 시각 점수와 견주며 갑니다.
- **월드** 기계 12대마다 목표 점수와 규칙이 다릅니다. 두 번 이어 놓치면 캡슐 하나를 더 넣어 줍니다.
- **대전** 내 최근 점수에 맞춘 쉬움·보통·어려움 상대 셋과 겨룹니다.
- **도감** 뽑은 인형을 모아 별, 판에 까는 천 6종, 목도리를 받습니다. 대표 동물 여섯은 저마다 다른 능력이 있습니다.
- **날마다** 7일 출석, 오늘의 도전, 주간 미션 3종, 달마다 새로 여는 30단계 패스.
- **소리** 음원 파일 없이 브라우저가 그 자리에서 만듭니다. 음악은 콤보, 피버, 마지막 10초에 맞춰 바뀝니다.

키보드만으로도 할 수 있고, 기기의 '움직임 줄이기' 설정을 따릅니다.

## 실행하기

Node.js 22가 필요합니다.

```bash
git clone https://github.com/Seung-Won-Yu/pangpang-anipang.git
cd pangpang-anipang
npm install
npm run dev
```

`http://127.0.0.1:5174/`에서 열립니다. 서버나 환경값은 없어도 됩니다.

| 명령                  | 하는 일                                                       |
| --------------------- | ------------------------------------------------------------- |
| `npm run build`       | `dist/`에 배포할 파일을 만든다                                |
| `npm run preview`     | 만든 파일을 `http://127.0.0.1:4174/`에서 본다                 |
| `npm run verify`      | 린트, 타입, 규칙 시험, 빌드를 차례로 확인한다                 |
| `npm run test:server` | 서버 함수를 이 컴퓨터의 에뮬레이터에 대고 시험한다(Java 25 이상 필요) |

`verify`와 두 시험은 서버 쪽 의존성도 쓰므로 `npm --prefix functions ci`를 먼저 한 번 실행합니다.

## 만든 방식

React 19, TypeScript, Vite로 만들었습니다. 온라인을 켜면 Firebase Auth, Firestore, Functions를 씁니다.

```mermaid
flowchart LR
  screen["화면<br/>src/game"] --> engine["한 판의 엔진<br/>rush.ts"]
  screen --> store["내 기록<br/>usePlayer.ts"]
  store -->|기본| device["이 기기<br/>localStorage"]
  store -->|온라인을 켰을 때| server["서버 함수<br/>functions/src"]
  device --> rules["보상과 성장 규칙<br/>functions/src/shared"]
  server --> rules
```

- **규칙은 한 벌입니다.** 하트, 보상, 미션, 패스, 상점 계산은 `functions/src/shared`에만 있고 화면과 서버가 같은 함수를 부릅니다.
- **판은 React 밖에서 돕니다.** `Rush`가 시간, 보드, 점수를 갖고 화면은 필요한 조각만 구독합니다. 점수가 바뀌어도 보드는 다시 그리지 않습니다.
- **온라인을 끄면 Firebase 코드를 받지 않습니다.** 공개한 사이트가 이 상태입니다.

```text
src/game/              화면과 한 판의 진행
  Game.tsx             로비, 판, 결과, 메뉴 전환
  rush.ts engine.ts    판의 진행, 매치와 특수 인형 계산
  goals.ts rules.ts    월드 목표, 점수와 콤보
  usePlayer.ts         내 기록을 읽고 바꾸는 곳
  useRuns.ts           판을 열고 끝내는 곳
  menu/                상점, 도감, 월드, 출석, 패스, 친구, 프로필
  sound.ts music.ts    효과음과 배경 음악
src/lib/               기기 저장(device.ts), 서버 연결(online.ts)
src/assets/            인형과 화면 그림
functions/src/shared/  화면과 서버가 함께 쓰는 규칙
functions/src/         서버 함수(play, player, social, commerce, ops)
functions/test/        규칙과 서버 시험
tools/                 인형과 천을 그리는 스크립트(Blender, Pillow 필요)
```

`localStorage` 키는 `anipang-`과 `ani-pang-`으로 시작합니다. 게임 이름이 바뀌기 전의 기록과 이어지므로 바꾸지 않습니다.

## 배포

`main`에 올리면 GitHub Actions가 검사하고 GitHub Pages에 올립니다. 온라인 계정과 랭킹을 켜는 방법은 [DEPLOY.md](DEPLOY.md)에 있습니다.

## 지금 상태와 다음 할 일

공개한 사이트는 기기 저장으로만 돌아갑니다. 계정, 친구, 길드, 온라인 랭킹, 결제는 코드와 시험까지 있고 실제 서비스에는 연결하지 않았습니다. 하던 일은 모두 `main`에 있어 새로 받으면 바로 이어 갈 수 있습니다.

**저장소에 없는 것**

- 온라인을 켤 때 쓰는 `.env.local`과 `functions/.env`. 이름은 [.env.example](.env.example)과 [DEPLOY.md](DEPLOY.md)에 있습니다. 공개판에는 필요 없습니다.
- 그림을 줄이기 전의 큰 렌더링. `tools/`의 스크립트로 다시 그립니다. Blender, Python 3, Pillow, NumPy가 필요합니다.

**정해 둔 것**

- 새 화면과 요소도 천과 바늘땀으로 만듭니다. 인형은 털이 짧은 봉제 인형이고, 반들거리는 고무나 평면 그림을 섞지 않습니다.
- 아무 데나 빨리 미는 것보다 길게 이을 곳을 고르는 쪽이 유리해야 합니다. 점수나 피버 값을 바꾸면 `Rush`에 가짜 시계와 봇을 붙여 다시 잽니다. 지금은 잘 고를 때 점수가 34~61% 높고, 대전에서 이기는 비율은 쉬움 61~65%, 보통 49~50%, 어려움 35~41%입니다. 점수가 커지면 서버의 한도(`functions/src/play/matches.ts`)도 봅니다.
- 첫 화면의 그림을 다 받은 뒤에 다음 화면을 미리 받습니다(`warmUp.ts`).

**남은 것**

- 실제 휴대폰의 Safari와 화면 낭독기로 확인하기
- 사람이 직접 해 보고 난이도 확인하기. 위의 값은 모두 봇으로 쟀습니다
- 개발 도구와 서버 패키지의 `npm audit` 경고 정리하기. 공개한 사이트에는 들어가지 않는 패키지입니다
- 온라인을 켤지 정하기. 켜는 순서는 [DEPLOY.md](DEPLOY.md)에 있습니다
