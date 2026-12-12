# 달숨 (Dalsum) — iOS 1.2.0

혼자 쓰려고 만든 오프라인 명상 앱입니다. 이름·화면·그림·소리·안내 글을 모두 새로 만들었고,
로그인·광고·인터넷 연결이 없습니다. 기록과 일기는 기기 안에만 저장됩니다.

이 저장소는 **iOS 판**입니다. 웹 화면(Preact)을 WKWebView 네이티브 래퍼로 감싼 형태이며,
소리·읽어 주기(TTS)·알림·잠금 화면 조작은 Objective-C(`ios/main.m`)가 직접 맡습니다.
Android 판은 별도 저장소입니다.

## 버전

| 항목 | 값 |
| --- | --- |
| 앱 버전 | 1.2.0 (`MARKETING_VERSION` / `CFBundleShortVersionString`) |
| 빌드 번호 | 3 (`CURRENT_PROJECT_VERSION` / `CFBundleVersion`) |
| 번들 ID | `app.dalsum` |
| 최소 iOS | 15.0 (`IPHONEOS_DEPLOYMENT_TARGET` / `MinimumOSVersion`) |
| 대상 기기 | iPhone 전용 (`TARGETED_DEVICE_FAMILY = 1`) |
| Xcode 프로젝트 | `ios/Dalsum.xcodeproj` (타겟 `Dalsum`, 스킴 `Dalsum`) |

## 들어 있는 기능

- **오늘**: 아침·낮·밤에 맞춘 추천과 그때마다 다른 풍경, 오늘 날짜의 위상대로 빛나는 달, 하루 목표, 기분 남기기
- **안내 명상 27편**: 8개 주제, 길이 4단계(짧게~아주 길게, 편당 1~14분), 자막, 문장 건너뛰기, 배경음 겹치기, 시작·끝 종
- **과정**: 여러 날 과정 5개(5~7일)와 21일 습관 만들기
- **자유 명상**: 시간 정하기, 중간 종, 배경음
- **호흡**: 5가지 박자(4·6, 상자 호흡, 4·7·8, 5·5, 3·3)와 직접 정하는 `나만의 호흡`, 안내음과 진동
- **소리**: 20가지(자연 9 · 일상 3 · 소음 3 · 음악 5)를 섞어 듣기, 소리별·전체 크기, 잠들면 끄기, 섞음 저장.
  모든 소리와 종 5종은 파일이 아니라 기기 안에서 계산해 만듭니다
- **풍경 감상**: 실사풍 풍경 12장을 화면 가득 띄워 두기. 어울리는 소리, 잠들면 끄기, 명상 배경으로 쓰기
- **달**: 지금의 달, 다가오는 삭·상현·보름·하현, 달 달력
- **일기**: 기분·감정 고르기, 오늘의 질문, 목록·달력·흐름 보기
- **나**: 모은 시간·횟수·연속 일수, 7일·한 달 돌아보기, 배지 14개, 즐겨찾기, 기록
- **알림**: 아침·낮·밤 세 가지 알림. 각각 시각과 요일을 정해 켜고 끕니다
- 화면을 꺼도 이어지는 재생, 잠금 화면·알림창의 멈춤/이어서/끄기 버튼

안내 명상은 녹음 파일이 아니라 기기의 글 읽기 기능(TTS)으로 읽습니다.
기기에 한국어 음성이 없으면 소리 없이 자막으로 진행합니다.
iPhone에서는 설정 앱의 손쉬운 사용 메뉴에서 읽어 주기용 한국어 음성을 고품질로 내려받으면 훨씬 자연스럽습니다.

## 빌드 방법

공통 준비: Node.js 22 이상.

```bash
npm install
node tools/build.mjs            # 웹 화면 → dist/www (Xcode 빌드 전에 반드시 먼저 실행)
```

`dist/www`는 `.gitignore` 대상이라 저장소에 들어 있지 않습니다. Xcode 프로젝트는
`dist/www`를 폴더 참조로 번들에 통째로 복사하므로, 웹 빌드 없이 Xcode 빌드만 하면
앱 안에 화면이 들어가지 않습니다.

### 방법 1 — Xcode에서 열기 (권장)

```bash
open ios/Dalsum.xcodeproj
```

1. Xcode 16 이상을 권장합니다 (프로젝트는 Xcode 16 형식, `objectVersion = 56`).
2. 타겟 `Dalsum`, 스킴 `Dalsum`을 고르고 기기를 연결한 뒤 ▶ Run.
3. 처음에는 서명 팀을 고르라는 안내가 나옵니다. 아래 "서명과 배포"를 참고하세요.
   서명 없이 빌드만 확인하려면 Product → Build (`⌘B`) 후, 서명 오류가 나면
   Signing & Capabilities에서 팀을 고르거나 아래 방법 2·3을 쓰세요.

### 방법 2 — clang으로 unsigned .ipa 만들기 (Xcode 프로젝트 없이)

```bash
bash ios/build.sh build/ios                               # 맥 (Xcode 명령줄 도구)
IOS_SDK=/path/to/iPhoneOS.sdk bash ios/build.sh build/ios  # 리눅스 (clang + ld64.lld + iPhoneOS SDK)
```

만들어지는 `.ipa`에는 Apple 개발자 서명이 없습니다. 아이폰에 넣을 때
Sideloadly·AltStore 같은 도구가 내 Apple ID로 서명을 입혀 줍니다.
자세한 설치 절차는 아래 "사이드로딩으로 설치하기"를 참고하세요.

### 방법 3 — GitHub Actions (맥이 없을 때)

저장소의 Actions 탭에서 워크플로를 실행하면 macOS 러너가 빌드합니다.

| 워크플로 | 하는 일 | 결과물 |
| --- | --- | --- |
| `ios` (`.github/workflows/ios.yml`) | `ios/build.sh`로 unsigned `.ipa` 생성 | `dalsum-ipa` |
| `ios-xcodebuild` (`.github/workflows/ios-xcodebuild.yml`) | `xcodebuild archive` (서명 없음, `CODE_SIGNING_ALLOWED=NO`) | `dalsum-xcarchive` |

두 워크플로 모두 수동 실행(`workflow_dispatch`)이며, Node 22 → `npm install` →
`node tools/build.mjs` → 빌드 → 아티팩트 업로드 순서로 돕니다.

## 서명과 배포

### 아직 Apple Developer Program에 가입하지 않았습니다

- Apple Developer Program 멤버십은 **연 ₩129,000**이며, 아직 결제·가입하지 않았습니다.
  그래서 이 저장소만으로는 App Store 제출이나 서명된 배포 빌드를 만들 수 없습니다.
- 가입하면 Xcode의 Signing & Capabilities에서 팀을 고르고 `CODE_SIGN_STYLE = Automatic`
  설정 그대로 서명하면 됩니다. 번들 ID `app.dalsum`은 Play Console의 Android 앱과
  같은 식별자를 씁니다(Play Console 개발자 계정의 앱과는 별개입니다).
- 멤버십 없이도 무료 Apple ID로 Xcode에서 직접 기기에 설치할 수 있습니다.
  단, 무료 계정으로 설치한 앱은 7일이 지나면 열리지 않아 다시 설치해야 하고,
  동시에 3개 앱까지만 됩니다.

### 서명된 아카이브를 CI에서 만들려면 (가입 후)

GitHub Secrets에 아래를 넣고 `ios-xcodebuild` 워크플로에서
`CODE_SIGNING_ALLOWED=NO`를 빼고 서명 인자를 추가하세요.
인증서·프로파일·비밀번호를 저장소에 직접 올리지 마세요.

| Secret | 내용 |
| --- | --- |
| `IOS_CERTIFICATE_P12` | 배포용 인증서(.p12, base64) |
| `IOS_CERTIFICATE_PASSWORD` | .p12 비밀번호 |
| `IOS_PROVISIONING_PROFILE` | 배포용 프로비저닝 프로파일(.mobileprovision, base64) |
| `KEYCHAIN_PASSWORD` | 임시 키체인 비밀번호 |

권장 절차: `security create-keychain` → 인증서 import → 프로파일을
`~/Library/MobileDevice/Provisioning Profiles/`에 복사 →
`xcodebuild archive -allowProvisioningUpdates` 또는 명시적
`-destination`·`CODE_SIGN_IDENTITY`·`PROVISIONING_PROFILE_SPECIFIER` 지정.
인증서 만료·프로파일 갱신은 주기적으로 확인해야 합니다.

### 사이드로딩으로 설치하기 (unsigned .ipa)

1. PC나 맥에 [Sideloadly](https://sideloadly.io) 또는 [AltStore](https://altstore.io)를 설치합니다.
2. 아이폰을 케이블로 연결하고 `dalsum.ipa`를 골라 내 Apple ID로 설치합니다.
3. 아이폰에서 **설정 → 일반 → VPN 및 기기 관리**로 가서 내 Apple ID를 신뢰합니다.
4. iOS 16 이상이면 **설정 → 개인정보 보호 및 보안 → 개발자 모드**를 켜고 다시 시작한 뒤,
   뜨는 확인 창에서 한 번 더 켭니다.
   (이 메뉴는 개발용 서명 앱을 한 번 설치한 뒤에야 나타납니다.)

무료 Apple ID로 설치한 앱은 7일이 지나면 열리지 않아, 같은 방법으로 다시 설치해야 합니다.
같은 Apple ID로 지우지 않고 덮어 설치하면 보통 자료가 남지만, 만일에 대비해
**나 → 설정 → 백업 파일 만들기**로 먼저 백업해 두세요.

## Android → iOS 권한 변환 내역

Android 판의 권한·기능을 iOS에 옮기면서 바뀐 점입니다.

| Android | iOS |
| --- | --- |
| 정확한 알람(`SCHEDULE_EXACT_ALARM`) + 부팅 후 재등록(`BootReceiver`) | 별도 처리 불필요. `UNUserNotificationCenter`로 예약한 알림은 **재부팅 후에도 유지**되므로, 부팅 리시버나 재등록 코드가 없습니다 |
| 포그라운드 서비스 미디어 재생(`PlaybackService`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`) | `UIBackgroundModes`의 `audio` (`ios/Info.plist`). 화면이 꺼져도 `AVFoundation` 오디오 세션으로 재생이 이어집니다 |
| 진동(`VIBRATE`) | iOS 대응 없음. 호흡 안내음은 소리로만 냅니다 |
| 웨이크락(`WAKE_LOCK`, 화면 켜 두기) | iOS 대응 없음. 화면 켜 두기는 iOS에서 별도 API로 구현하지 않았습니다 |
| 알림 권한(`POST_NOTIFICATIONS`, Android 13+) | `UNUserNotificationCenter` 승인 요청(`requestAuthorization`). 처음 재생할 때 한 번 묻습니다 |
| 인터넷 권한 | 없음 그대로. 앱은 오프라인 전용이며 네트워크 요청을 하지 않습니다 |
| 기울기 센서 | iOS에서는 화면을 처음 누르는 순간 기울기 값을 쓰도록 스스로 허락하게 만들었습니다(묻는 창이 뜨지 않게 했습니다). 값은 화면을 그리는 데만 쓰고, 저장하거나 어디로 보내지 않습니다 |

## 소스 구조

```
web/      화면과 로직 (Preact + JSX)
            src/audio 소리 합성 · src/data 안내 글·목록·풍경 정보 · src/fx 풍경과 달(WebGL 셰이더)·입자 · src/lib 달 위상 계산
            img 풍경 그림과 달 지도 · fonts 줄인 글꼴
ios/      WKWebView 껍데기 (Objective-C, main.m 한 파일): 오디오 엔진, TTS, 알림, 잠금 화면 조작
            Dalsum.xcodeproj/ Xcode 프로젝트 (타겟 Dalsum, iPhone 전용, iOS 15.0+)
            AppIcon.xcassets/AppIcon.appiconset/ 앱 아이콘 (1024 포함 12개 사이즈)
            Info.plist 번들 ID app.dalsum, 버전 1.2.0(3), 백그라운드 오디오
            build.sh Xcode 프로젝트 없이 clang으로 unsigned .ipa를 만드는 스크립트
            icons/ 원본 아이콘 PNG 5장 (60@2x/3x, 76@2x, 83.5@2x, 1024)
tools/    빌드·시험 도구. build.mjs가 웹 소스를 dist/www로 만든다
.github/workflows/
            ios.yml clang unsigned .ipa (기존 유지)
            ios-xcodebuild.yml xcodebuild archive (서명 없음)
```

## 시험

Chrome이 필요합니다. 경로가 다르면 환경 변수 `CHROME`에 실행 파일 경로를 넣습니다.

```bash
node tools/test-smoke.mjs   # 첫 화면과 탭
node tools/test-flows.mjs   # 명상·호흡·소리·일기·과정·설정·백업 흐름
node tools/test-scenes.mjs  # 풍경 12장·달 화면·달 달력·명상 화면 풍경·나만의 호흡·기울이기 안내
node tools/test-motion.mjs  # 입체 달·꾸밈 움직임·나가는 움직임·'가볍게'·동작 줄이기
node tools/test-ios.mjs     # iOS 껍데기와 주고받는 약속(가짜 기기로 확인)
node tools/test-pwa.mjs     # 오프라인 보관
node tools/test-moon.mjs    # 달 위상 계산(화면 없이 돕니다)
```

## 확인한 것과 못 한 것

확인했습니다.

- 웹 빌드: `node tools/build.mjs`가 `dist/www/index.html`·`app.js`·`app.css`를 새로 만듭니다
  (이 Linux VM에서 확인, `app.js` 약 265 KB, 그림 50개 889 KB).
- 웹 화면 자동 시험 6종이 모두 통과합니다(7 + 15 + 11 + 8 + 9 + 3 단계, 콘솔 오류 없음).
  실제 Chrome을 띄워 버튼을 누르는 방식입니다.
- Java와 Objective-C 코드는 오류 없이 컴파일됩니다. Objective-C는 `-Wall` 기준 경고 0건
  (오래된 API·지원 버전 경고 두 종류는 꺼 둔 상태).
- IPA(기존 clang 빌드): 압축 무결성, arm64 실행 파일 형식, 최소 iOS 15.0, 버전 1.2.0(3),
  안에 든 웹 파일이 빌드 결과와 같습니다.

**못 했습니다. 이 작업은 Linux VM에서 했고, 맥·Xcode·아이폰이 없었습니다.**

- **Xcode 빌드를 검증하지 못했습니다.** `ios/Dalsum.xcodeproj`는 `project.pbxproj`를
  직접 작성한 것으로, macOS + Xcode 16에서 열어 빌드·아카이브해 봐야 합니다.
  프로젝트 파일의 괄호 균형과 모든 참조 ID의 존재는 이 VM에서 기계적으로 확인했지만,
  그것이 Xcode가 실제로 빌드에 성공한다는 뜻은 아닙니다.
  처음 여는 맥에서 `xcodebuild -project ios/Dalsum.xcodeproj -scheme Dalsum
  -destination 'generic/platform=iOS' -configuration Release CODE_SIGNING_ALLOWED=NO
  archive -archivePath build/Dalsum.xcarchive`를 돌려 확인해 주세요.
- GitHub Actions 워크플로 2종(`ios`, `ios-xcodebuild`)도 실제 러너에서 돌려 보지 못했습니다.
- 앱을 실제 아이폰에서 실행해 보지 못했습니다. 화면을 끈 상태의 재생, 잠금 화면 버튼,
  알림, 실제 TTS 음성, 아이폰의 노치·키보드 배치는 기기에서 확인이 필요합니다.
- 풍경·달·움직임을 실제 폰에서 보지 못했습니다. 시험과 미리보기는 그래픽 칩 없이
  소프트웨어로 그리는 Chrome에서 돌렸습니다.
- 기울이기는 Android·iPhone 모두 실제 기기에서 확인하지 못했습니다.
- 소리는 파형 수치로만 점검했고 귀로 들어 보지 못했습니다.

처음 설치하면 "안내 명상 1편 → 화면 끄기 → 끝 종", "소리 섞기 → 잠들면 끄기",
"풍경 감상 → 폰 기울여 보기"를 먼저 해 보시길 권합니다.
문제가 있으면 iOS는 맥 사파리의 개발자용 메뉴(웹 속성)로 로그를 볼 수 있습니다.

## 알아 둘 점

- **개인용 설정**: iOS 판은 화면이 꺼져도 다음 문장을 읽을 수 있도록 무음 소리를 이어 틀고,
  디버깅용 웹 속성을 켜 두었습니다. 개인용으로는 문제없지만 App Store 심사 기준에는 맞지 않습니다.
- **안내 음성의 한계**: 기기 합성 음성이라 성우 녹음만큼 자연스럽지 않습니다. iOS의 말 빠르기는 어림값입니다.
- **건강 안내**: 달숨은 쉬는 것을 돕는 도구이며 진단이나 치료를 대신하지 않습니다.
- **서명 키**: 이 iOS 저장소에는 Android 서명 키(`dalsum-personal.keystore`)를 포함하지 않았습니다.
  공개 저장소에 올리지 마세요.

## 라이선스

- 달숨의 코드·안내 글·그림: MIT (`LICENSE`)
- [Preact](https://preactjs.com) — MIT
- [Pretendard](https://github.com/orioncactus/pretendard), [Gowun Batang](https://github.com/yangheeryu/Gowun-Batang), [Cormorant Garamond](https://github.com/CatharsisFonts/Cormorant) — SIL Open Font License 1.1.
  본문 글꼴(Pretendard)과 제목 글꼴(Gowun Batang)은 앱이 쓸 글자만 남긴 판입니다.
  Pretendard의 허락 글은 고친 글꼴이 그 이름을 쓰지 못하게 하므로
  본문 글꼴의 이름을 `Dalsum Gothic`으로 바꿨습니다.

네 가지 허락 글 전문은 앱 안의 `licenses/` 폴더에 들어 있습니다.

그림(풍경·달 지도·아이콘)은 모두 이 앱을 위해 직접 계산해 만들었고, 다른 곳에서 가져온 사진이나 그림은 들어 있지 않습니다.
