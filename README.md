# 말랑

복슬복슬한 동물 인형을 60초 동안 맞춰 뽑는 React 기반 매치 퍼즐 프로토타입입니다. 60초 러시, 스테이지, 대전 모드와 로비·캐릭터·미션·랭킹 흐름을 구현했으며, Firebase가 없어도 로컬 모드로 플레이할 수 있습니다.

플레이: <https://seung-won-yu.github.io/pangpang-anipang/>

**React 19** · **TypeScript** · **Vite** · **Tailwind CSS** · **Firebase**

![말랑 로비](docs/images/pangpang-anipang-home.png)

![피버가 켜진 60초 러시](docs/images/pangpang-anipang-play.png)

## 프로젝트 개요

| 영역        | 구현 내용                                                   |
| ----------- | ----------------------------------------------------------- |
| 게임 플레이 | 매치, 콤보, 피버, 특수 인형 3종과 합체, 도움 아이템         |
| 플레이 모드 | 60초 러시, 스테이지 진행, 로컬·온라인 대전                  |
| 메타 시스템 | 출석, 일일·주간 미션, 시즌 패스, 상점, 캐릭터 도감          |
| 소셜        | 친구 코드, 친구 랭킹, 프로필과 공유                         |
| 저장 방식   | 기본 localStorage, 선택적 Firebase Auth·Firestore·Functions |

## 핵심 기능

- 손가락을 따라오는 드래그. 다른 인형이 터지고 떨어지는 동안에도 계속 밀 수 있음
- 천과 바늘땀으로 꾸민 인형 뽑기 기계 화면. 보드를 두른 전구 60개가 1초에 하나씩 꺼지며 남은 시간을 보여 줌
- 하트·별 표시줄과 아래 다섯 칸 메뉴로 어디서든 옮겨 다니는 로비. 보상을 받거나 레벨이 오르면 크게 띄워 알림
- 다섯 칸을 채우면 켜지는 피버. 셋을 이으면 반 칸, 넷 이상이면 두 칸이 차고 점수도 커서, 아무 데나 빨리 미는 것보다 길게 이을 곳을 찾는 쪽이 유리함
- 맞바꾸면 합쳐져 더 크게 터지는 특수 인형. 끝까지 남긴 특수 인형은 마지막에 한꺼번에 터지며 보너스 점수가 붙음
- 이은 모양에 따라 다른 특수 인형. 4개는 둘레를 터뜨리는 웃는 인형, 한 줄 5개는 한 동물을 모두 뽑는 캡슐, 꺾인 5개는 세로줄과 맨 아랫줄을 훑는 집게
- 내 최고 기록의 같은 시각 점수와 비교하는 실시간 표시, 판의 흐름에 반응하는 대표 동물
- 대표 동물마다 다른 능력(추가 시간, 콤보 시작값, 피버 길이 등)이 실제 판에 적용
- 매 판 기본으로 받는 도움 아이템에 더해, 상점과 보상으로 모은 것을 종류마다 2개까지 사용. 해머는 원하는 인형 하나를 뽑음
- 음원 파일 없이 Web Audio로 만드는 효과음과 배경 음악. 음악은 콤보와 피버, 마지막 10초에 맞춰 달라지고 음악·효과음·진동을 따로 끌 수 있음
- 방향키와 스페이스만으로도 플레이 가능, 움직임 줄이기 설정 반영
- 세로·가로로 든 휴대폰과 PC에 맞춰 바뀌는 배치. 휴대폰의 뒤로 가기는 열려 있는 화면을 하나씩 닫음
- 월드 도전 12단계. 스테이지마다 목표 점수와 기계의 규칙(동물 5종, 집게를 넣고 시작, 빨리 차는 피버 등)이 다르고 별을 3개까지 땀. 두 번 이어 놓치면 다음 판에 캡슐 하나를 더 넣어 줌. 규칙이 달라 최고 기록과 랭킹에는 넣지 않음
- 판에서 뽑은 인형을 동물마다 모아 별, 판에 까는 천 6종, 대표 동물이 두르는 목도리를 받는 도감. 대표 동물과 날마다 정해지는 한 동물은 두 배, 둘이 겹치면 세 배로 셈
- 7일 출석, 날마다 바뀌고 실력에 맞춰 어려워지는 오늘의 도전, 주간 미션 3종, 달마다 새로 시작하는 시즌 패스 30단계. 지난달에 안 받은 패스 보상은 자동으로 들어옴
- 상대의 점수 흐름을 실시간으로 비교하는 대전. 로컬에서는 내 최근 점수에 맞춘 쉬움·보통·어려움 연습 상대 셋, 온라인에서는 Firebase Functions
- 하트는 월드와 대전에만 쓰고, 60초 러시는 로컬에서 하트 없이 계속 플레이. 월드와 대전을 도중에 나가면 놓친 판, 진 판으로 침
- 오늘·주간·전체 범위의 로컬/온라인 랭킹
- Google·Apple·Kakao 계정 연결을 고려한 Firebase 인증 구조
- Firebase 연결이 없거나 실패해도 로컬 데이터로 계속 동작하는 fallback

## 빠른 시작

```bash
npm install
npm run dev
```

개발 서버는 기본적으로 `http://127.0.0.1:5174/`에서 실행됩니다.

프로덕션 빌드와 미리보기:

```bash
npm run build
npm run preview
```

## Firebase 연결

Firebase 없이도 게스트·로컬 모드로 실행할 수 있습니다. 온라인 계정, 랭킹, 친구, 대전 기능을 연결하려면 환경 파일을 준비합니다.

```bash
cp .env.example .env.local
```

필요한 Firebase 값을 `.env.local`에 입력한 뒤 기능 플래그를 활성화합니다. 비밀값과 로컬 환경 파일은 Git에 커밋하지 않습니다.

## 품질 확인

```bash
npm ci
npm --prefix functions ci
npm run lint
npm run typecheck
npm run verify
```

`npm run verify`는 프론트엔드 lint·type check·build와 Cloud Functions build·lint를 순서대로 실행합니다. 전체 검증 전에는 루트와 `functions/`의 의존성을 각각 설치해야 합니다.

## 프로젝트 구조

```text
src/game/Game.tsx    계정·하트와 화면 전환
src/game/rush.ts     한 판의 진행(React와 분리된 엔진)
src/game/engine.ts   매치 찾기, 특수 인형 범위 계산
src/game/rules.ts    시간·점수·미션·성장 규칙과 저장 형식
src/game/saveRun.ts  끝난 판의 기록·보상·랭킹 저장
src/game/goals.ts    월드 스테이지의 목표와 규칙, 대전 상대의 점수 흐름
src/game/wardrobe.ts 고른 판 천과 목도리에 맞는 그림 고르기
src/game/sound.ts    효과음, music.ts는 배경 음악, prefs.ts는 켜고 끄기
src/game/use*.ts     계정·친구·보상·랭킹·뒤로 가기·점수판 구독 훅
src/game/*.tsx       로비, 보드, 게임, 결과 화면과 화면별 CSS
src/game/menu/       상점·도감·월드·출석·패스·친구·프로필 화면
src/styles.css       색·글자 크기·간격 기준과 공용 단추
src/lib/             플레이어, 랭킹, 대전, 인형 모으기, 소셜, 날짜 계산, Firebase 연결
src/lib/liveOps/     출석·미션, 시즌 패스, 월드 진행, 캐릭터 성장, 상점
src/assets/          동물 캐릭터와 UI 이미지
tools/plush.py       봉제 인형 여섯 마리: 천 조각, 털, 단추 눈, 수놓은 입
tools/render_toys.py 인형·집게·전구 테두리·누름 단추를 입체로 그리기(Blender 필요)
tools/render_sewn.py  바늘땀이 있는 천 조각과 단추 바탕 그리기(Blender 필요)
tools/render_icons.py 로고와 아이콘 21개를 입체로 그리기(Blender 필요)
tools/build_art.py   그린 원본을 게임 크기의 WebP로 줄이고 판 천 물들이기(Pillow 필요)
functions/src/       Firebase Callable Functions
docs/images/         README 화면 이미지
firestore.rules      Firestore 접근 규칙
.github/workflows/   main에 올라온 코드를 GitHub Pages로 배포
DEPLOY.md            GitHub Pages와 선택적 온라인 모드 배포 절차
```

### 게임 진행과 화면의 분리

`rush.ts`의 `Rush`가 시간·보드·점수를 갖고, 화면은 필요한 조각만 구독합니다. 점수나 콤보가 바뀌어도 보드는 다시 그리지 않고, 블록 이동은 브라우저 합성 단계에서 움직입니다. 입자와 점수 글자는 캔버스 하나에 그립니다.

### 브라우저에 저장하는 값

게임 화면이 직접 쓰는 키입니다. 계정·하트·랭킹은 `src/lib/`이 따로 저장합니다. 게임 이름은 말랑으로 바뀌었지만, 저장된 기록이 이어지도록 키와 저장소 이름은 그대로 둡니다.

| 키                                                          | 내용                                              |
| ----------------------------------------------------------- | ------------------------------------------------- |
| `anipang-progress-v1`                                       | 레벨, 별, 연속 도전                               |
| `anipang-best`                                              | 최고 점수                                         |
| `anipang-best-pace-v1`                                      | 최고 기록 판의 초별 점수(없으면 비교 표시만 생략) |
| `anipang-player-name`, `anipang-onboarding-seen`            | 이름, 안내 확인                                   |
| `anipang-sound-v1`, `anipang-music-v1`, `anipang-haptic-v1` | 효과음·음악·진동 설정                             |

## 배포

`main`에 코드가 올라오면 GitHub Actions가 빌드해 GitHub Pages로 배포합니다. 이 주소에서는 서버 없이 돌아가며, 진행 기록과 랭킹은 플레이한 기기의 브라우저에만 저장됩니다. 온라인 계정과 랭킹을 켜는 방법은 [DEPLOY.md](DEPLOY.md)에 있습니다.

## 상태

게임과 주요 메타 시스템을 검증하기 위한 프로토타입입니다. 외부 서비스 없이 로컬 플레이가 가능하며, 운영 환경에서는 Firebase 프로젝트·인증 제공자·Firestore 규칙·Functions 배포를 별도로 구성해야 합니다.
