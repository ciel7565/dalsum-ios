#!/usr/bin/env bash
# 달숨 iOS 앱 꾸러미(.ipa)를 Xcode 프로젝트 없이 만든다.
#   clang(컴파일·링크) → Dalsum.app 폴더 채우기 → Payload/ 로 묶어 .ipa(zip)
#
# 만들어지는 .ipa 에는 Apple 개발자 서명이 없다. 아이폰에 넣을 때 Sideloadly·AltStore 같은 도구가
# 내 Apple ID로 서명을 입혀 준다(README 참고).
#
# 쓰는 법:
#   node tools/build.mjs                                    # 먼저 웹 화면을 dist/www 에 만든다
#   ios/build.sh [결과폴더]                                  # macOS: Xcode 명령줄 도구가 있으면 그대로 된다
#   IOS_SDK=/path/to/iPhoneOS.sdk ios/build.sh [결과폴더]    # 리눅스: clang + ld64.lld + iPhoneOS SDK
#
# 환경 변수:
#   IOS_SDK   iPhoneOS SDK 폴더. macOS에서는 비워 두면 xcrun 이 찾아 준다.
#   LD64      리눅스에서 쓸 링커(ld64.lld). 비워 두면 PATH 에서 찾는다.
#
# 지원하는 가장 낮은 iOS는 15.0 이다(Info.plist 의 MinimumOSVersion 과 아래 -target 이 같아야 한다).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
WWW="$ROOT/dist/www"
OUT="${1:-$ROOT/build/ios-$(date +%Y%m%d-%H%M%S)}"
APP="$OUT/Payload/Dalsum.app"
TARGET="arm64-apple-ios15.0"
FRAMEWORKS=(UIKit WebKit AVFoundation MediaPlayer UserNotifications QuartzCore CoreGraphics Foundation)

[ -f "$WWW/index.html" ] || { echo "dist/www 가 없습니다. 먼저 'node tools/build.mjs' 를 실행하세요." >&2; exit 1; }
[ -e "$OUT" ] && { echo "결과 폴더가 이미 있습니다: $OUT (다른 이름을 주세요)" >&2; exit 1; }
for t in zip iconv; do
  command -v "$t" >/dev/null || { echo "필요한 도구가 없습니다: $t" >&2; exit 1; }
done

FLAGS=(-target "$TARGET" -fobjc-arc -fmodules -fno-autolink -Os -Wall -Wno-unguarded-availability -Wno-deprecated-declarations)
for f in "${FRAMEWORKS[@]}"; do FLAGS+=(-framework "$f"); done

mkdir -p "$APP" "$OUT/modules"
FLAGS+=("-fmodules-cache-path=$OUT/modules")

echo "① 컴파일"
if [ "$(uname)" = "Darwin" ]; then
  SDK="${IOS_SDK:-$(xcrun --sdk iphoneos --show-sdk-path)}"
  xcrun --sdk iphoneos clang "${FLAGS[@]}" -isysroot "$SDK" -o "$APP/Dalsum" "$HERE/main.m"
else
  SDK="${IOS_SDK:?IOS_SDK 에 iPhoneOS SDK 폴더 경로를 넣어 주세요}"
  [ -d "$SDK/System/Library/Frameworks" ] || { echo "iPhoneOS SDK 가 아닙니다: $SDK" >&2; exit 1; }
  LD="${LD64:-}"
  if [ -z "$LD" ]; then
    for c in ld64.lld ld64.lld-20 ld64.lld-19 ld64.lld-18 ld64.lld-17 ld64.lld-16; do
      if command -v "$c" >/dev/null; then LD="$(command -v "$c")"; break; fi
    done
  fi
  [ -n "$LD" ] || { echo "ld64.lld 링커가 없습니다(lld 꾸러미를 설치하거나 LD64 에 경로를 넣어 주세요)" >&2; exit 1; }
  # -mlinker-version: 링커가 Apple 것이 아니라서 clang 이 옛 링커용 옵션을 넘기지 않도록 버전을 알려 준다
  # -adhoc_codesign : 서명 자리만 채운다(진짜 서명은 기기에 넣을 때 입힌다)
  clang "${FLAGS[@]}" -isysroot "$SDK" "--ld-path=$LD" -mlinker-version=820 -Wl,-adhoc_codesign \
    -o "$APP/Dalsum" "$HERE/main.m"
fi
[ -s "$APP/Dalsum" ] || { echo "컴파일에 실패했습니다" >&2; exit 1; }

echo "② 앱 폴더 채우기"
cp "$HERE/Info.plist" "$APP/Info.plist"
printf 'APPL????' > "$APP/PkgInfo"
cp "$HERE"/icons/*.png "$APP/"
mkdir -p "$APP/ko.lproj"
printf '"CFBundleDisplayName" = "달숨";\n"CFBundleName" = "달숨";\n' | iconv -f UTF-8 -t UTF-16 > "$APP/ko.lproj/InfoPlist.strings"
cp -R "$WWW" "$APP/www"
if [ "$(uname)" = "Darwin" ] && command -v codesign >/dev/null; then
  codesign --force --sign - "$APP" >/dev/null 2>&1 || true   # 임시 서명. 기기에 넣을 때 다시 입혀진다.
fi

echo "③ .ipa 로 묶기"
(cd "$OUT" && zip -qry dalsum.ipa Payload)

echo "완성: $OUT/dalsum.ipa ($(du -h "$OUT/dalsum.ipa" | cut -f1))"
