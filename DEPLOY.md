# 배포

기본은 GitHub Pages입니다. 서버도 비밀값도 필요 없습니다. [온라인 켜기](#온라인-켜기)부터는 계정과 랭킹이 필요할 때만 봅니다.

## GitHub Pages

`main`에 올리면 `.github/workflows/pages.yml`이 린트, 타입, 시험, 빌드를 거쳐 <https://seung-won-yu.github.io/pangpang-anipang/>에 올립니다. 1~2분 걸립니다.

- **다시 올리기** Actions 탭에서 `GitHub Pages 배포`를 골라 Run workflow를 누릅니다.
- **되돌리기** `main`에서 문제가 된 커밋을 `git revert`해 올리거나, 잘 됐던 실행을 다시 돌립니다.
- **다른 곳에 올리기** `npm run build`로 만든 `dist/`를 그대로 올립니다. 경로가 상대 주소라 하위 폴더에서도 됩니다.

진행 기록은 플레이한 브라우저에 남습니다. 주소나 기기가 바뀌면 이어지지 않고, 브라우저 데이터를 지우면 사라집니다.

## 온라인 켜기

익명 계정, 기기 옮기기, 친구, 길드, 랭킹, 대전이 켜집니다. Functions를 쓰므로 Firebase 요금제가 Blaze(쓴 만큼 내는 요금제)여야 합니다.

### 1. Firebase 준비

1. 프로젝트에 웹 앱을 등록합니다.
2. Authentication에서 익명 로그인을 켭니다. 계정 잇기를 쓰려면 Google, Apple, Kakao(OpenID Connect, 공급자 ID `oidc.kakao`)도 켭니다.
3. Authentication 설정의 승인된 도메인에 사이트 주소를 넣습니다.
4. Firestore 데이터베이스를 프로덕션 모드로 만듭니다. 위치는 함수와 같은 `asia-northeast3`(서울)이 좋습니다.

### 2. 서버 올리기

`functions/.env`에 쓸 값만 적습니다. 이 파일은 git에 들어가지 않습니다. 아무 값이 없어도 게임은 됩니다.

| 이름                                                                                      | 언제 필요한가                                                                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `LIVEOPS_ADMIN_UIDS`                                                                      | 알림 발송과 주간 정산을 손으로 돌릴 사람의 계정 ID. 쉼표로 나눈다                                 |
| `AD_UNIT_IDS`                                                                             | 광고 보상을 줄 광고 자리. 비우면 모두 거절한다                                                    |
| `UNITY_ADS_SSV_SECRET`, `UNITY_LEVELPLAY_SSV_SECRET`                                      | Unity 광고의 서명 확인                                                                            |
| `GOOGLE_PLAY_PACKAGE_NAME`                                                                | Google Play 결제 확인. 함수의 서비스 계정에 Play Console 권한도 준다                              |
| `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_BUNDLE_ID`, `APPLE_IAP_PRIVATE_KEY` | App Store 결제 확인                                                                               |
| `ALLOW_TEST_PURCHASES`                                                                    | `true`면 시험 결제에도 상품을 준다. App Store 심사 동안에도 켜 둔다                               |
| `ENFORCE_APP_CHECK`                                                                       | `true`면 App Check를 통과한 요청만 받는다. 화면에는 아직 App Check가 없어서 지금 켜면 모두 막힌다 |

```bash
npm --prefix functions ci
```

```bash
npm run deploy:firebase
```

`package.json`에 적힌 프로젝트로 Firestore 규칙, 색인, 함수를 올립니다. 다른 프로젝트에 올릴 때는 `--project` 값을 바꿉니다. 색인과 기한 지난 기록 지우기(TTL)도 `firestore.indexes.json`에 있어서 따로 만들 것이 없습니다.

광고사에 넣을 콜백 주소는 배포가 끝나면 나오는 `adCallback` 주소 뒤에 `/admob` 또는 `/unity`를 붙인 것입니다.

### 3. 화면 켜기

`.env.example`을 `.env.local`로 복사해 웹 앱 설정값을 넣고 `VITE_FIREBASE_ENABLED=true`로 둡니다. Pages에 올리는 빌드는 `pages.yml`의 빌드 단계에 같은 값을 넣어야 켜집니다. 이 값들은 브라우저에 그대로 보이는 공개 설정이라 숨길 것이 아닙니다.

켜고 나면 처음 온 사람은 새 계정으로 시작합니다. 기기에 있던 기록은 지우지 않지만 온라인 기록으로 옮기지도 않습니다.

## 서버가 막는 것과 막지 못하는 것

- 브라우저는 Firestore를 직접 읽거나 쓰지 못합니다. 모든 일은 함수가 합니다.
- 하트, 보상, 미션, 상점은 서버가 셈합니다. 결제와 광고 보상은 거래 하나에 한 번만 줍니다.
- 판의 점수는 **그럴듯한지만** 봅니다. 걸린 시간, 뽑은 칸에 견준 점수·콤보·인형 수를 확인합니다. 한 수씩 다시 돌려 보지는 않으므로, 그 안에서 부풀린 점수는 걸러 내지 못합니다.

## 이 컴퓨터에서 시험하기

Firebase 에뮬레이터를 쓰고 진짜 프로젝트에는 닿지 않습니다. Java 25 이상이 필요합니다.

```bash
npm run test:server
```

화면까지 붙여 보려면 아래 두 명령으로 에뮬레이터를 켜고 `npm run dev`를 실행합니다. `.env.local`에는 `VITE_FIREBASE_ENABLED=true`, `VITE_FIREBASE_EMULATORS=true`, `VITE_FIREBASE_PROJECT_ID=demo-malang`을 넣고 나머지 설정값은 아무 글자나 채웁니다.

```bash
npm run functions:build
```

```bash
npx firebase-tools@16 emulators:start --only auth,functions,firestore --project demo-malang
```

## 잘 안 될 때

| 보이는 것                              | 볼 곳                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 온라인을 켰는데 기기 기록으로 시작한다 | 익명 로그인을 켰는지, 웹 앱 설정값이 같은 프로젝트의 것인지                                        |
| 계정 잇기 창이 바로 닫힌다             | 승인된 도메인과 그 로그인 방법을 켰는지. Kakao는 공급자 ID가 `oidc.kakao`인지                      |
| 모든 요청이 거절된다                   | `ENFORCE_APP_CHECK`를 켜지 않았는지                                                                |
| 결제가 준비되지 않았다고 나온다        | 마켓별 환경값을 넣고 함수를 다시 올렸는지                                                          |
| 광고를 봐도 하트가 오르지 않는다       | `AD_UNIT_IDS`에 그 광고 자리가 있는지. 하루 한도를 넘었거나 하트가 가득 차도 오르지 않는다         |
| 주간 보상이 빠졌다                     | 함수 기록에서 `settleWeekOnMonday`를 보고, `settleWeek`를 다시 부른다. 여러 번 불러도 한 번만 준다 |
