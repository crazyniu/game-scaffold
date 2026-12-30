#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source tools/cocos/creator.sh
if [ "$#" -gt 0 ]; then die "请运行 ./package.sh，然后输入菜单编号。"; fi

# 难度调试的各档关卡（约 20 MB）只给开发版用，打的包里不要（docs/10 第 9 节）：构建前挪出 assets，构建完挪回来。
# 构建前本来就清空导入缓存（cocos_build_once），挪走的文件不会残留在包里。中途被打断没挪回来的，下次运行开头先挪回来
LAB_DIR="$CLIENT/assets/resources/config/levels_lab"
LAB_STASH="$CLIENT/.levels_lab_stash"
lab_restore() {
  [ -d "$LAB_STASH" ] || return 0
  [ -e "$LAB_DIR" ] && die "${LAB_STASH} 和 ${LAB_DIR} 都在，手动看一下留哪个（levels_lab 在 git 里，可以 git checkout 恢复）"
  mv "$LAB_STASH/levels_lab" "$LAB_DIR"
  [ ! -f "$LAB_STASH/levels_lab.meta" ] || mv "$LAB_STASH/levels_lab.meta" "$LAB_DIR.meta"
  rmdir "$LAB_STASH"
}
lab_restore

# Online levels (game.json onlineLevels, docs/15): the package ships levels 1..bundled only, the rest come from R2.
# Level files above that move out of assets before the build and back after (same as levels_lab above)
LEVELS_DIR="$CLIENT/assets/resources/config/levels"
ONLINE_STASH="$CLIENT/.levels_online_stash"
online_restore() {
  [ -d "$ONLINE_STASH" ] || return 0
  local f target
  # An interrupted build can leave a stash beside newly edited or checked-out level files.
  # Check every collision before restoring anything, so neither version of a conflicting file is lost.
  for f in "$ONLINE_STASH"/*; do
    [ -e "$f" ] || continue
    target="$LEVELS_DIR/${f##*/}"
    if [ -e "$target" ] || [ -L "$target" ]; then
      if ! { [ -f "$f" ] && [ ! -L "$f" ] && [ -f "$target" ] && [ ! -L "$target" ] && cmp -s "$f" "$target"; }; then
        die "Cannot restore ${f##*/}: ${target} differs from ${f}. Both copies were kept."
      fi
    fi
  done
  for f in "$ONLINE_STASH"/*; do
    [ -e "$f" ] || continue
    target="$LEVELS_DIR/${f##*/}"
    if [ -f "$target" ] && [ ! -L "$target" ] && cmp -s "$f" "$target"; then
      rm "$f"
    else
      mv -n "$f" "$LEVELS_DIR/"
    fi
  done
  rmdir "$ONLINE_STASH"
}
online_restore
# Move level files above the bundled count out (a file git checkout put back while one is already stashed is dropped)
online_stash() {
  local bundled f name num moved=0
  bundled="$(node -p "const o=require('./tools/native/game.cjs').onlineLevels; o && o.enabled ? o.bundled : 0")"
  [ "$bundled" -gt 0 ] && [ -d "$LEVELS_DIR" ] || return 0
  mkdir -p "$ONLINE_STASH"
  for f in "$LEVELS_DIR"/level_*.json; do
    [ -e "$f" ] || continue
    name="$(basename "$f" .json)"
    num="${name#level_}"
    num="${num%%_*}"
    case "$num" in *[!0-9]*|'') continue ;; esac
    [ "$((10#$num))" -gt "$bundled" ] || continue
    for g in "$f" "$f.meta"; do
      [ -e "$g" ] || continue
      if [ -e "$ONLINE_STASH/$(basename "$g")" ]; then rm -f "$g"; else mv "$g" "$ONLINE_STASH/"; fi
    done
    moved=$((moved + 1))
  done
  if [ "$moved" -gt 0 ]; then echo "· online levels: the package ships levels 1-${bundled}, ${moved} later level files stay out (moved back after the build)"; fi
}

# 构建重来前还原 assets，但这次打包的 platform.json 留着：它是 apply.mjs 刚按这次的产物写的（上架包还是测试包、
# 真实广告位还是测试广告位、带不带作弊键），一起还原成仓库里那份的话，重来的那一遍打出来的就不是要的包（docs/12 第 3 节）
discard_keep_platform() {
  local keep="$CLIENT/assets/resources/config/platform.json" tmp
  tmp="$(mktemp)"
  cp "$keep" "$tmp"
  discard_changes "$CLIENT/assets"
  cp "$tmp" "$keep"
  rm -f "$tmp"
}

# discard_keep_platform ran git checkout on assets, which put back the files moved out above: take them out again
redo_stash() {
  if [ -d "$LAB_STASH" ]; then rm -rf "$LAB_DIR" "$LAB_DIR.meta"; fi
  online_stash
}

cocos_build() {
  local platform="$1" code=0
  need_cocos
  if [ -d "$LAB_DIR" ]; then
    mkdir -p "$LAB_STASH"
    mv "$LAB_DIR" "$LAB_STASH/levels_lab"
    [ ! -f "$LAB_DIR.meta" ] || mv "$LAB_DIR.meta" "$LAB_STASH/levels_lab.meta"
    echo "· 难度调试的数据不进包（构建完挪回来）"
  fi
  online_stash
  # 资源导入偶发坏掉（.meta 被改成 importer "*"）：还原 .meta 重来，最多 3 次（和 run.sh 一样，docs/12）
  local try
  for try in 1 2 3; do
    code=0
    cocos_build_once "$platform" || code=$?
    if [ "$code" -eq 36 ] && ! import_broken; then break; fi
    if [ "$code" -eq 35 ]; then
      # 构建说成功了，产物里却缺场景组件的注册（check-build.mjs）：和导入坏了一样，还原 .meta、清缓存重来
      echo "! 第 $try 次构建的脚本包不全，还原 .meta 后清缓存重来"
      discard_keep_platform
      redo_stash
    elif import_broken; then
      echo "! 第 $try 次构建资源导入坏了（importer \"*\"），还原 .meta 后重来"
      discard_keep_platform
      redo_stash
      code=1
    fi
  done
  lab_restore
  online_restore
  [ "$code" -eq 36 ] || die "Cocos 构建 ${platform} 失败（退出码 ${code}）"
  if import_broken; then die 'Cocos 资源导入失败，请检查编辑器生成的 .meta 后重试。'; fi
  echo "构建完成：client/build/$platform"
}

# ---------------------------------------------------------------- 原生包（docs/10-scaffold.md）

# Version of a store package (AAB, IPA): version and build must be above the last one UPLOADED for this system (docs/06 §4), read from
# store/uploads.txt. Packages that were only built do not count. $1 = android / ios
check_store_version() {
  node tools/release/uploads.mjs check "$1" || exit 1
}

# Every store package is audited as soon as it is built (engine splash, release switches, ad units, ids, versions...): one that fails must
# not be uploaded. With GAME_ALLOW_INCOMPLETE=1 (a package for own checks) the result is only shown. GAME_PLACEHOLDER=1: the empty package
# that opens a new game's Google Play entry (docs/06 section 4), its level files may be missing
store_audit() {
  local placeholder=""
  # Only the explicit Google Play placeholder build may omit levels; 0/false and iOS remain strict.
  case "$1" in
    *.aab) [ "${GAME_PLACEHOLDER:-}" != 1 ] || placeholder=1 ;;
  esac
  node tools/release/audit.mjs ${placeholder:+--placeholder} "$1" && return 0
  [ "${GAME_ALLOW_INCOMPLETE:-}" = 1 ] || die "The package failed the release audit (above): do not upload ${1}"
  echo "! GAME_ALLOW_INCOMPLETE=1: this package is only for own checks, never for a store"
}

# iOS 的 Google Mobile Ads + UMP：下载到 client/native/engine/ios/sdk/（不进仓库），iOS 工程的 CMakeLists 链它。
# game.json 关了广告（ads.enabled 为 false）时不下载，CMakeLists 也不链。
# 上架包（ipa）开着广告却拿不到 SDK 就停下：原来下载失败照样往下打，传上去的包没有广告；测试包按没有广告编译
ios_sdk() {
  local mode="${1:-}" dir="$CLIENT/native/engine/ios/sdk" tmp fw
  if [ "$(node -p "require('./tools/native/game.cjs').ads.enabled === true")" != true ]; then
    echo "· game.json 关了广告，这次不带广告 SDK"
    return 0
  fi
  if [ ! -d "$dir/GoogleMobileAds.xcframework" ] || [ ! -d "$dir/UserMessagingPlatform.xcframework" ]; then
    echo "· 下载 Google Mobile Ads iOS SDK …"
    tmp="$(mktemp -d)"
    if curl -fsSL -o "$tmp/sdk.zip" https://dl.google.com/googleadmobadssdk/googlemobileadssdkios.zip && (cd "$tmp" && unzip -q sdk.zip); then
      mkdir -p "$dir"
      find "$tmp" -maxdepth 3 -name '*.xcframework' -type d -exec cp -R {} "$dir/" \;
    fi
    rm -rf "$tmp"
  fi
  for fw in GoogleMobileAds UserMessagingPlatform; do
    [ -d "$dir/$fw.xcframework" ] && continue
    [ "$mode" = ipa ] && die "广告 SDK 没下载下来（缺 ${fw}.xcframework）：上架包不能没有广告，检查网络后重试，或手动解压到 ${dir}/"
    echo "! 缺 ${fw}.xcframework（SDK 下载失败），这次按没有广告编译（测试包）"
    return 0
  done
  ls "$dir"
}

# iOS 的 Firebase（Analytics + Crashlytics）：game.json 开了 firebase、并且放了 firebase/GoogleService-Info.plist 时，
# 下载官方的 Firebase.zip（约 400 MB，只下一次），把要用的那几个 xcframework 拷到 client/native/engine/ios/sdk/firebase/（不进仓库）。
# 版本固定在 FIREBASE_IOS_VERSION，升级时改这里，下次打包自动重下。上架包拿不到这个版本就停下，测试包按没有 Firebase 编译
FIREBASE_IOS_VERSION=13.2.0
ios_firebase_sdk() {
  local mode="${1:-}" dir="$CLIENT/native/engine/ios/sdk/firebase" tmp sub
  [ -f "$CLIENT/native/engine/ios/GoogleService-Info.plist" ] || return 0
  if [ ! -f "$dir/.version" ] || [ "$(cat "$dir/.version")" != "$FIREBASE_IOS_VERSION" ]; then
    echo "· 下载 Firebase iOS SDK ${FIREBASE_IOS_VERSION}（约 400 MB）…"
    tmp="$(mktemp -d)"
    if curl -fL --progress-bar -o "$tmp/firebase.zip" "https://github.com/firebase/firebase-ios-sdk/releases/download/${FIREBASE_IOS_VERSION}/Firebase.zip" \
      && (cd "$tmp" && unzip -q firebase.zip 'Firebase/FirebaseAnalytics/*' 'Firebase/FirebaseCrashlytics/*'); then
      rm -rf "$dir"; mkdir -p "$dir"
      # 拷的时候保留符号链接（Firebase 的说明：不然签名会坏）
      for sub in FirebaseAnalytics FirebaseCrashlytics; do
        (cd "$tmp/Firebase/$sub" && cp -RP ./* "$dir/")
      done
      echo "$FIREBASE_IOS_VERSION" > "$dir/.version"
    fi
    rm -rf "$tmp"
  fi
  if [ ! -d "$dir/FirebaseCore.xcframework" ] || [ ! -x "$dir/upload-symbols" ] || [ "$(cat "$dir/.version" 2>/dev/null)" != "$FIREBASE_IOS_VERSION" ]; then
    [ "$mode" = ipa ] && die "Firebase SDK 没下载下来：上架包不能没有统计，检查网络后重试"
    # CMakeLists 只看 sdk/firebase 里有没有框架：版本不对、没拷全的删掉，编出来的才和下面说的一样
    rm -rf "$dir"
    echo "! Firebase SDK 没下载下来，这次按没有 Firebase 编译（测试包）"
  fi
  return 0
}

# Cocos 3.8.8 预编译的 libwebp.a 和 Xcode 27 的链接器不兼容（成员没对齐，libtool 直接重打会把 arm64 丢掉），
# 拆成目标文件再打包一份对齐的（真机 arm64、模拟器 x86_64；iOS 工程的 CMakeLists 用它）
ios_fix_webp() {
  local src work arch dst="$CLIENT/native/engine/ios/sdk/libwebp/libwebp.a"
  src="$(dirname "$(dirname "$COCOS")")/Resources/resources/3d/engine/native/external/ios/libs/libwebp.a"
  [ -f "$src" ] || { echo "! 没找到 ${src}，跳过"; return 0; }
  [ -f "$dst" ] && [ "$dst" -nt "$src" ] && lipo -info "$dst" | grep -q arm64 && return 0
  mkdir -p "$(dirname "$dst")"
  work="$(mktemp -d)"
  for arch in arm64 x86_64; do
    mkdir "$work/$arch"
    lipo -thin "$arch" "$src" -output "$work/$arch/in.a"
    (cd "$work/$arch" && ar -x in.a && chmod 644 ./*.o && xcrun libtool -static -o "../$arch.a" ./*.o)
  done
  lipo -create "$work/arm64.a" "$work/x86_64.a" -output "$dst" || { echo "! libwebp 重新打包失败"; rm -f "$dst"; }
  rm -rf "$work"
}

# xcode 工程和 scheme：Cocos 按构建配置的 name 起名（name-mobile）
ios_project() {
  local proj
  proj="$(ls -d "$CLIENT"/build/ios/proj/*.xcodeproj 2>/dev/null | head -1)"
  [ -n "$proj" ] || die "没找到 Xcode 工程（client/build/ios/proj/*.xcodeproj），请先在打包菜单中导出 Xcode 工程"
  echo "$proj"
}

# 仓库挪过位置（换目录、换硬盘）后，build/ios/proj 的 CMakeCache 还记着原来的路径，CMake 拒绝生成，
# Cocos 构建报「native 的钩子函数 onAfterBuild 执行失败」。对不上就删掉这个生成出来的工程，重新生成
ios_stale_project() {
  local cache="$CLIENT/build/ios/proj/CMakeCache.txt" home
  [ -f "$cache" ] || return 0
  home="$(sed -n 's/^CMAKE_HOME_DIRECTORY:INTERNAL=//p' "$cache" | head -1)"
  [ -n "$home" ] || return 0
  if [ "$home" = "$CLIENT/native/engine/ios" ] || [ "$home" = "$(cd "$CLIENT/native/engine/ios" && pwd -P)" ]; then return 0; fi
  echo "· Xcode 工程是在别的路径生成的（${home}），删掉重新生成"
  rm -rf "$CLIENT/build/ios/proj"
}

ios_build() {
  local mode="${1:-}" proj scheme team
  [ "$mode" != ipa ] || check_store_version ios
  # 只有 IPA（传 App Store）用真实广告位，其它产物用 Google 的测试广告位（tools/native/apply.mjs）
  GAME_RELEASE="$([ "$mode" = ipa ] && echo 1 || echo 0)" GAME_CHEATS=1 GAME_TARGET=ios node tools/native/apply.mjs || die "按 game.json 改写原生工程失败"
  ios_sdk "$mode"
  ios_firebase_sdk "$mode"
  ios_fix_webp
  ios_stale_project
  # Preserve the working tree's launch artwork while Creator exports its templates.
  (
    ios_dir="$CLIENT/native/engine/ios"
    saved_launch="$(mktemp -d)"
    for image in "$ios_dir"/LaunchScreenBackground*.png; do
      [ ! -f "$image" ] || cp -p "$image" "$saved_launch/"
    done
    restore_launch() {
      for image in "$saved_launch"/*.png; do
        [ ! -f "$image" ] || cp -p "$image" "$ios_dir/"
      done
      rm -rf "$saved_launch"
    }
    trap restore_launch EXIT
    cocos_build ios
  )
  proj="$(ios_project)"
  scheme="$(basename "$proj" .xcodeproj)-mobile"
  team="$(node -e 'console.log(require("./tools/native/game.cjs").ios.team || "")')"
  case "$mode" in
    "") echo "✓ Xcode 工程：${proj}（用 Xcode 打开可以直接装到手机上调试）" ;;
    sim)
      # 只编 arm64（Apple 芯片的 Mac）：Cocos 预编译库的 x86_64 模拟器部分和 Xcode 27 的链接器不兼容
      xcodebuild -jobs 8 -project "$proj" -scheme "$scheme" -sdk iphonesimulator -configuration Debug ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
        -derivedDataPath "$CLIENT/build/ios/derived" CODE_SIGNING_ALLOWED=NO build > "$CLIENT/build/ios/sim.log" 2>&1 \
        || { grep -E "error:|BUILD FAILED" "$CLIENT/build/ios/sim.log" | head -30; die "模拟器版编译失败（全文 client/build/ios/sim.log）"; }
      # Cocos 生成的工程在模拟器上排除了 arm64（EXCLUDED_ARCHS，引擎的预编译库没有 arm64 模拟器切片），只编 arm64 时 xcodebuild
      # 什么都不编也报成功。没编出可执行文件就照实说，别当编译通过
      local simapp
      simapp="$(ls -td "$CLIENT"/build/ios/proj/Debug-iphonesimulator/*.app "$CLIENT"/build/ios/derived/Build/Products/Debug-iphonesimulator/*.app 2>/dev/null | head -1 || true)"
      [ -n "$simapp" ] && [ -f "$simapp/$(basename "$simapp" .app)" ] \
        || die "模拟器版没有编出可执行文件（Cocos 的工程在模拟器上排除了 arm64），这台 Mac 上模拟器版用不了；查编译用「3 未签名真机 App」"
      echo "✓ 模拟器版编译通过：${simapp}"
      ;;
    dev)
      xcodebuild -jobs 8 -project "$proj" -scheme "$scheme" -sdk iphoneos -configuration Release \
        -derivedDataPath "$CLIENT/build/ios/derived-dev" CODE_SIGNING_ALLOWED=NO build > "$CLIENT/build/ios/dev.log" 2>&1 \
        || { grep -E "error:|BUILD FAILED" "$CLIENT/build/ios/dev.log" | sort -u | head -30; die "真机版编译失败（全文 client/build/ios/dev.log）"; }
      echo "✓ 真机版（Release、不签名）编译通过"
      ;;
    phone)
      # Signed test app for the owner's iPhone, Google's test ad units. Building never installs: ./run.sh phone-install does (it takes the
      # lock of the phone and compares the save). Before 2026-12-25 this step installed by itself as soon as an iPhone answered
      [ -n "$team" ] || die "game.json 的 ios.team 还没填（Apple 开发者账号的 Team ID）"
      local log="$CLIENT/build/ios/phone.log" app
      xcodebuild -jobs 8 -project "$proj" -scheme "$scheme" -sdk iphoneos -configuration Release \
        -derivedDataPath "$CLIENT/build/ios/derived-phone" DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic \
        -allowProvisioningUpdates build > "$log" 2>&1 \
        || { grep -E "error:|BUILD FAILED" "$log" | sort -u | head -30; die "签名版编译失败（全文 client/build/ios/phone.log）"; }
      # Cocos 生成的工程把产物放在 proj/Release-iphoneos/（不在 derivedData 里）；两处都找，取最新的
      app="$(ls -td "$CLIENT"/build/ios/proj/Release-iphoneos/*.app "$CLIENT"/build/ios/derived-phone/Build/Products/Release-iphoneos/*.app 2>/dev/null | head -1 || true)"
      [ -n "$app" ] || die "编译通过了，但没找到打好的 App（client/build/ios/proj/Release-iphoneos/）"
      codesign -dv "$app" 2>&1 | grep "TeamIdentifier=$team" >/dev/null || die "${app} 没有用 ${team} 签名（全文 client/build/ios/phone.log）"
      echo "✓ Signed test app: ${app}"
      echo "  Nothing was installed. On the phone: ./run.sh phone-install"
      ;;
    ipa)
      [ -n "$team" ] || die "game.json 的 ios.team 还没填（Apple 开发者账号的 Team ID）"
      # 先看工具链够不够苹果的上传门槛（Xcode 26 / iOS 26 SDK，和 tools/native/archive.mjs 的 MIN_XCODE 一致），不够就别花十分钟归档
      local xv; xv="$(xcodebuild -version 2>/dev/null | sed -n 's/^Xcode \([0-9]*\).*/\1/p')"
      [ "${xv:-0}" -ge 26 ] || die "这台 Mac 的 Xcode 是 ${xv:-未知}，App Store 现在要 Xcode 26 / iOS 26 SDK 或更新才收"
      local out="$CLIENT/build/ios/release"
      rm -rf "$out"; mkdir -p "$out"
      xcodebuild -jobs 8 -project "$proj" -scheme "$scheme" -sdk iphoneos -configuration Release \
        -archivePath "$out/app.xcarchive" DEVELOPMENT_TEAM="$team" -allowProvisioningUpdates "${IOS_SYMBOLS[@]}" archive > "$out/archive.log" 2>&1 \
        || { grep -E "error:|ARCHIVE FAILED" "$out/archive.log" | head -30; die "归档失败（全文 client/build/ios/release/archive.log）"; }
      ios_check_archive "$out/app.xcarchive" "$out"
      store_audit "$out/app.xcarchive"
      cat > "$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>teamID</key><string>${team}</string>
  <key>signingStyle</key><string>automatic</string>
</dict></plist>
PLIST
      xcodebuild -exportArchive -archivePath "$out/app.xcarchive" -exportPath "$out" \
        -exportOptionsPlist "$out/ExportOptions.plist" -allowProvisioningUpdates > "$out/export.log" 2>&1 \
        || { tail -20 "$out/export.log"; die "导出 ipa 失败"; }
      ios_upload_dsyms "$out/app.xcarchive"
      ios_archive_note "$out" > "$out/archive.txt"
      echo "· 归档记录（client/build/ios/release/archive.txt）：$(tr '\n' ' ' < "$out/archive.txt")"
      echo "✓ ipa：$(ls "$out"/*.ipa)（菜单「6 上传 App Store Connect」直接传，或用 Transporter 上传）"
      ;;
    *) die "未知的 iOS 产物" ;;
  esac
}

# Crash reports are readable only with the dSYM of that very build: Apple takes it from the archive with the upload (App Store Connect,
# Xcode's Organizer), Crashlytics gets it from ios_upload_dsyms. Cocos's project has debug information off, so the archive had no
# dSYM without this and the upload ended with "Upload Symbols Failed". The information goes into the dSYM only, not into the app
IOS_SYMBOLS=(GCC_GENERATE_DEBUGGING_SYMBOLS=YES DEBUG_INFORMATION_FORMAT=dwarf-with-dsym)

# The dSYM of every uploaded build is kept (build/ is emptied by the next package): client/build/dsyms/<version>_<build>.zip, outside Git
ios_keep_dsyms() {
  local archive="$1" name zip
  name="$(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleShortVersionString' "$archive/Info.plist")_$(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleVersion' "$archive/Info.plist")"
  zip="$CLIENT/build/dsyms/${name}.zip"
  if [ -z "$(ls "$archive/dSYMs" 2>/dev/null)" ]; then echo "! No dSYM in the archive: crash reports of ${name} stay unreadable"; return 0; fi
  mkdir -p "$(dirname "$zip")"
  if ditto -c -k --keepParent "$archive/dSYMs" "$zip"; then echo "✓ dSYM kept: ${zip}"; else echo "! The dSYM could not be kept: ${zip}"; fi
}

# 带 Firebase 的上架包：把归档里的 dSYM 传给 Crashlytics，崩溃堆栈才看得懂（传失败不挡上架，提示手动补传）
ios_upload_dsyms() {
  local archive="$1" tool="$CLIENT/native/engine/ios/sdk/firebase/upload-symbols" plist="$CLIENT/native/engine/ios/GoogleService-Info.plist"
  [ -f "$plist" ] && [ -x "$tool" ] || return 0
  if [ ! -d "$archive/dSYMs" ] || [ -z "$(ls "$archive/dSYMs")" ]; then
    echo "! 归档里没有 dSYM，Crashlytics 的崩溃堆栈会看不懂"
    return 0
  fi
  echo "· 把 dSYM 传给 Crashlytics …"
  "$tool" -gsp "$plist" -p ios "$archive/dSYMs" > "$CLIENT/build/ios/release/dsym.log" 2>&1 \
    && echo "✓ dSYM 已传给 Crashlytics" \
    || echo "! dSYM 没传上（全文 client/build/ios/release/dsym.log）；之后补传：${tool} -gsp ${plist} -p ios ${archive}/dSYMs"
}

# 归档自检：从归档里那个 App 本身读 Bundle ID、版本、构建号、Team、语言、隐私清单、SDK 和打进去的游戏配置
# （tools/native/archive.mjs）。构建完才拷进去的文件（CMakeLists 的 game_copy_into_app）原来只拷到了普通构建的目录，
# 归档里没有，装手机测不出来（缺 GoogleService-Info.plist 时 Firebase 一启动就崩，会被 App Store 拒）。
# 过了把读到的记在 $2/app.txt，隐私清单汇总在 $2/privacy.txt
ios_check_archive() {
  node tools/native/archive.mjs "$1" --privacy "$2/privacy.txt" > "$2/app.txt" \
    || die "归档没过自检（上面列的问题），这样的包不能传"
  echo "✓ 归档自检过了：$(grep -v '^appHash=' "$2/app.txt" | tr '\n' ' ')"
}

# xcframework 的版本号（读真机那份 framework 的 Info.plist）：没有这个 SDK 写「无」，读不出来写「未知」
ios_fw_version() {
  local p=""
  p="$(ls "$1"/ios-arm64*/*.framework/Info.plist 2>/dev/null | head -1)" || true
  if [ -z "$p" ]; then echo 无; return 0; fi
  /usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$p" 2>/dev/null || echo 未知
}

# 归档的来历：「4 IPA」打完写进 release/archive.txt（代码的提交、归档自检读到的那些和整个 App 的指纹、带进去的 SDK 版本），
# 「6 上传」时重读一遍比（ios_upload_confirm）。广告 SDK 从官方地址下的是当时的最新版、只在 sdk/ 里没有时下一次，所以记下版本
ios_archive_note() {
  local sdk="$CLIENT/native/engine/ios/sdk"
  echo "commit=$(git rev-parse HEAD)"
  cat "$1/app.txt"
  echo "ads=$(ios_fw_version "$sdk/GoogleMobileAds.xcframework")"
  echo "ump=$(ios_fw_version "$sdk/UserMessagingPlatform.xcframework")"
  echo "firebase=$(cat "$sdk/firebase/.version" 2>/dev/null || echo 无)"
}

# 上传前核对：归档是不是现在这份代码打的、归档本身和打包时记的是不是同一个。原来只看归档在不在，
# 上一轮打的旧归档（代码、构建号都旧）也照传，记录和归档对不对得上也不查。对不上就列出来，输入 y 才接着传
# （Bundle ID、版本、构建号、Team 和 game.json 对不上的，归档自检直接不放行）
ios_upload_confirm() {
  local note="$1/archive.txt" bad="" k want have head ans
  head="$(git rev-parse HEAD)"
  if [ -f "$note" ]; then
    echo "· 这份归档：$(grep -v '^appHash=' "$note" | tr '\n' ' ')"
    while IFS='=' read -r k want; do
      have="$(sed -n "s/^${k}=//p" "$note" | head -1)"
      [ "$have" = "$want" ] && continue
      if [ "$k" = commit ] && [ -n "$have" ] && git cat-file -e "${have}^{commit}" 2>/dev/null; then
        bad="${bad}\n  提交：归档是 ${have:0:7}，现在是 ${want:0:7}（之后又有 $(git rev-list --count "${have}..${want}" 2>/dev/null || echo '?') 个提交）"
      elif [ "$k" = appHash ]; then
        bad="${bad}\n  归档里的 App 和打包时记的不是同一个（换过、改过，或者记录是别的归档的）"
      else
        bad="${bad}\n  ${k}：记录里是 ${have:-（没记）}，归档里是 ${want}"
      fi
    done <<NOW
commit=${head}
$(cat "$1/app.txt")
NOW
  else
    bad="\n  没有归档记录（client/build/ios/release/archive.txt），不知道是哪份代码打的"
  fi
  if [ -z "$bad" ]; then
    echo "✓ 归档就是现在这份代码（${head:0:7}）打的，和记录一致"
    return 0
  fi
  printf '! 归档和记录、现在的代码对不上：%b\n' "$bad"
  printf '还要传这份吗？输入 y 接着传，直接回车停下：'
  IFS= read -r ans || ans=""
  [ "$ans" = y ] || die "没传。先选「4 IPA」重新打，再传"
}

# 把上一次「4 IPA」打好的归档传到 App Store Connect：用 Xcode 里登录的开发者账号（Xcode → Settings → Accounts），不另要密码。
# 传之前重做一遍归档自检、核对记录。传完 15–30 分钟后在 App Store Connect 里出现这个构建号
ios_upload() {
  local out="$CLIENT/build/ios/release" team
  [ -d "$out/app.xcarchive" ] || die "没有打好的归档（client/build/ios/release/app.xcarchive），先选「4 IPA」"
  team="$(node -e 'console.log(require("./tools/native/game.cjs").ios.team || "")')"
  [ -n "$team" ] || die "game.json 的 ios.team 还没填"
  # 传商店的这一步不认 GAME_ALLOW_INCOMPLETE：试玩包、测试广告位一律不放行
  GAME_ALLOW_INCOMPLETE= ios_check_archive "$out/app.xcarchive" "$out"
  ios_upload_confirm "$out"
  cat > "$out/UploadOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>${team}</string>
  <key>signingStyle</key><string>automatic</string>
</dict></plist>
PLIST
  echo "· 上传到 App Store Connect（构建号 $(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleVersion' "$out/app.xcarchive/Info.plist")）…"
  xcodebuild -exportArchive -archivePath "$out/app.xcarchive" -exportPath "$out/upload" \
    -exportOptionsPlist "$out/UploadOptions.plist" -allowProvisioningUpdates > "$out/upload.log" 2>&1 \
    || { grep -iE "error|fail" "$out/upload.log" | sort -u | head -15; die "上传失败（全文 client/build/ios/release/upload.log）"; }
  ios_keep_dsyms "$out/app.xcarchive"
  node tools/release/uploads.mjs add ios "$(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleShortVersionString' "$out/app.xcarchive/Info.plist")" \
    "$(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleVersion' "$out/app.xcarchive/Info.plist")" \
    || echo "! The upload is not noted in store/uploads.txt: ./run.sh upload-note ios <version> <build>"
  echo "✓ 已上传到 App Store Connect，处理完（15–30 分钟）在 App 的「构建版本」里能选到"
}

# Google Play upload key (docs/10 §4): this game's own signing settings in ~/keys/<codeName>-upload.properties, outside Git,
# never the shared ~/.gradle/gradle.properties (another game's key sits there; from Perch Sort's package.sh, 2026-12-13).
# Created here on the first AAB: password typed in, key file outside the repository, to be backed up (Google resets lost keys)
KEY_PROPS="${GAME_KEY_PROPS:-$HOME/keys/$(node -p "require('./tools/native/game.cjs').codeName")-upload.properties}"
# 没有这个文件（第一次打 AAB）或没有这一项时输出空串：set -e + pipefail 下 grep 找不到会让整个脚本无声退出
key_prop() { { grep -E "^$1=" "$KEY_PROPS" 2>/dev/null || true; } | tail -1 | cut -d= -f2-; }
find_keytool() {
  local k
  for k in "$(command -v keytool 2>/dev/null)" "${JAVA_HOME:-}/bin/keytool" \
           "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" \
           "$(/usr/libexec/java_home 2>/dev/null)/bin/keytool"; do
    if [ -n "$k" ] && [ -x "$k" ] && "$k" -help >/dev/null 2>&1; then echo "$k"; return; fi
  done
}
android_upload_key() {
  local store pw pw2 kt
  store="$(key_prop RELEASE_STORE_FILE)"
  if [ -n "$store" ]; then
    [ -f "$store" ] || die "${KEY_PROPS} 里的上传密钥 ${store} 不存在（换了电脑？从备份拷回来）"
    echo "· 上传密钥：${store}"
    return 0
  fi
  kt="$(find_keytool)"
  [ -n "$kt" ] || die "没找到 keytool（装 Android Studio 或 JDK）"
  echo "还没有 Google Play 的上传密钥，现在生成一个（只做一次）。"
  echo "密码只有你知道；密钥文件和密码都要备份好，丢了就不能更新游戏，要找 Google 重置。"
  printf '密钥文件放哪（回车 = %s）：' "$HOME/keys/$(node -p "require('./tools/native/game.cjs').codeName")-upload.jks"
  IFS= read -r store || exit 1
  store="${store:-$HOME/keys/$(node -p "require('./tools/native/game.cjs').codeName")-upload.jks}"
  [ ! -e "$store" ] || die "${store} 已经存在：要用它就把四个 RELEASE_ 变量写进 ${KEY_PROPS}（docs/10 第 4 节）"
  while :; do
    printf '设一个密码（至少 6 位，输入时不显示）：'; IFS= read -rs pw || exit 1; echo
    printf '再输一遍：'; IFS= read -rs pw2 || exit 1; echo
    [ "${#pw}" -ge 6 ] && [ "$pw" = "$pw2" ] && break
    echo "两次不一样或不到 6 位，重来。"
  done
  mkdir -p "$(dirname "$store")"
  "$kt" -genkeypair -keystore "$store" -alias upload -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$pw" -keypass "$pw" -dname "CN=$(node -p 'require("./tools/native/game.cjs").name.en || "Game"' 2>/dev/null)" >/dev/null 2>&1 \
    || die "生成上传密钥失败"
  mkdir -p "$(dirname "$KEY_PROPS")"
  {
    echo "# Google Play 上传密钥（./package.sh 生成于 $(date +%F)）"
    echo "RELEASE_STORE_FILE=$store"
    echo "RELEASE_STORE_PASSWORD=$pw"
    echo "RELEASE_KEY_ALIAS=upload"
    echo "RELEASE_KEY_PASSWORD=$pw"
  } > "$KEY_PROPS"
  chmod 600 "$KEY_PROPS" "$store"
  echo "✓ 上传密钥：${store}（签名配置在 ${KEY_PROPS}）"
  keys_backup "$store"
}

# A new key goes onto the owner's external drive at once (docs/06 §6.1). The tool there copies the keys and settings of the games in its
# own table, prints no password and deletes nothing. A game that is not in the table yet is not copied, so look for the key itself
KEY_BACKUP="${GAME_KEY_BACKUP:-$(ls /Volumes/*/密钥/备份工具/backup.py 2>/dev/null | head -1 || true)}"
keys_backup() {
  local store="$1" root sum
  root="$(dirname "$(dirname "$KEY_BACKUP")")"
  if [ ! -f "$KEY_BACKUP" ]; then
    echo "! NOT BACKED UP: the drive with the backup tool (docs/06 §6.1) is not mounted. Connect it and run its backup.py"
    echo "  Without a copy of ${store} and ${KEY_PROPS} the game cannot be updated when this Mac is lost"
    return 0
  fi
  python3 "$KEY_BACKUP" > /dev/null 2>&1 || echo "! The backup tool ended with an error: python3 ${KEY_BACKUP}"
  sum="$(shasum -a 256 "$store" | cut -d' ' -f1)"
  if find "$root" -type f -size -64k -exec shasum -a 256 {} + 2>/dev/null | grep -q "^$sum"; then
    echo "✓ The key is backed up on the external drive"
  else
    echo "! NOT BACKED UP: the key is not on the drive. Add this game to the table in ${KEY_BACKUP} and run it again"
  fi
}

# 16 KB 内存页（Google Play 要求，targetSdk 35 起）：AAB 里每个 .so 的 LOAD 段要按 16 KB（0x4000）对齐。
# 查不了（没有 readelf、解不开、一个 arm64 原生库都没有）或者没对齐都算失败：原来这几种都打印通过、照样出包。
# APK 的 ZIP 对齐由 Google Play 从 AAB 生成 APK 时负责，不在这里查；传上去以后 Play Console 的 App Bundle 浏览器里还会再查一遍
android_check_16k() {
  local aab="$1" ndk="$2" tmp readelf so hdr aligns bad=0 n=0
  readelf="$(ls -d "$ndk"/toolchains/llvm/prebuilt/*/bin/llvm-readelf 2>/dev/null | head -1)"
  [ -x "$readelf" ] || { echo "✗ 没找到 llvm-readelf（${ndk}），查不了 16 KB 页"; return 1; }
  tmp="$(mktemp -d)"
  if ! unzip -q -o "$aab" 'base/lib/*' -d "$tmp"; then
    rm -rf "$tmp"; echo "✗ 解不开 ${aab} 里的原生库，查不了 16 KB 页"; return 1
  fi
  for so in "$tmp"/base/lib/arm64-v8a/*.so; do
    [ -f "$so" ] || continue
    n=$((n + 1))
    # 先把 readelf 的结果拿出来再判断：原来直接接管道，readelf 读失败时输出是空的，grep 什么都不匹配就当成对齐了
    if ! hdr="$("$readelf" -lW "$so" 2>&1)"; then
      echo "✗ $(basename "$so")：readelf 读不了（${hdr%%$'\n'*}）"; bad=1; continue
    fi
    aligns="$(printf '%s\n' "$hdr" | awk '$1=="LOAD"{print $NF}')"
    if [ -z "$aligns" ]; then
      echo "✗ $(basename "$so")：没有 LOAD 段，查不了对齐"; bad=1
    elif printf '%s\n' "$aligns" | grep -qvE '^0x(4000|8000|10000)$'; then
      echo "✗ $(basename "$so") 没有按 16 KB 对齐（$(printf '%s' "$aligns" | sort -u | tr '\n' ' ')）"; bad=1
    fi
  done
  rm -rf "$tmp"
  [ "$n" -gt 0 ] || { echo "✗ AAB 里没有 arm64-v8a 的原生库，查不了 16 KB 页"; return 1; }
  [ "$bad" = 0 ] || { echo "✗ 16 KB 内存页检查没过（上面几个原生库），Google Play 会拒（docs/06）"; return 1; }
  echo "✓ 16 KB 内存页：arm64 的 ${n} 个原生库都按 16 KB 对齐"
}

# Android Gradle 插件和 Gradle：Cocos 3.8.8 生成的是 8.10.1、8.11.1，Play 管理中心「请使用 R8 优化」要插件 9.0 以上（docs/06 第 4 节）
AGP=9.0.1
GRADLE=9.1.0
android_build() {
  local mode="${1:-apk}" proj
  [ "$mode" != aab ] || check_store_version android
  # 只有 AAB（传 Google Play）用真实广告位，其它产物用 Google 的测试广告位（tools/native/apply.mjs）
  [ "$mode" != aab ] || android_upload_key
  GAME_RELEASE="$([ "$mode" = aab ] && echo 1 || echo 0)" GAME_CHEATS=1 GAME_TARGET=android node tools/native/apply.mjs || die "按 game.json 改写原生工程失败"
  local sdk ndk cfg cand
  # SDK：ANDROID_HOME，或者 Android Studio 的默认位置，或者外接盘上的 /Volumes/*/Android/sdk
  sdk="${ANDROID_HOME:-}"
  if [ -z "$sdk" ]; then
    for cand in "$HOME/Library/Android/sdk" /Volumes/*/Android/sdk; do
      if [ -d "$cand/platforms" ] && [ -d "$cand/ndk" ]; then sdk="$cand"; break; fi
    done
  fi
  [ -n "$sdk" ] && [ -d "$sdk/platforms" ] || die "没找到 Android SDK（装 Android Studio，或设 ANDROID_HOME；也会找外接盘上的 /Volumes/*/Android/sdk）"
  # NDK：ANDROID_NDK_HOME，或者 SDK 里 ndk/ 下版本最新的那个（版本号都是两位数起，按字面排序就行）
  ndk="${ANDROID_NDK_HOME:-$(ls -d "$sdk"/ndk/*/ 2>/dev/null | sort | tail -1)}"
  ndk="${ndk%/}"
  [ -d "$ndk" ] || die "没找到 Android NDK（Android Studio → SDK Manager → SDK Tools 装 NDK，或设 ANDROID_NDK_HOME）"
  echo "· Android SDK：$sdk"
  echo "· Android NDK：$ndk"
  # SDK、NDK 路径不用去 Cocos 偏好设置里填：带进这次的构建参数（sdkPath、ndkPath，Cocos 3.8 命令行构建支持），文件不进仓库
  cfg="$CLIENT/build-config/.android.local.json"
  SDK="$sdk" NDK="$ndk" node -e '
    const fs = require("fs");
    const [src, dst] = process.argv.slice(1);
    const c = JSON.parse(fs.readFileSync(src, "utf8"));
    c.packages.android = { ...c.packages.android, sdkPath: process.env.SDK, ndkPath: process.env.NDK };
    fs.writeFileSync(dst, JSON.stringify(c, null, 2) + "\n");
  ' "$CLIENT/build-config/android.json" "$cfg"
  NDK_ROOT="$ndk" ANDROID_SDK_ROOT="$sdk" ANDROID_HOME="$sdk" COCOS_BUILD_CONFIG="$cfg" cocos_build android
  proj="$CLIENT/build/android/proj"
  [ -x "$proj/gradlew" ] || die "没找到 Gradle 工程：$proj"
  # 生成的 Gradle 工程：最低 Android 版本按 game.json 的 android.minSdk（Cocos 生成的不跟它走），Android Gradle 插件和 Gradle 换成上面的版本；
  # 两个 R8 开关见 docs/06 第 4 节。优化型资源缩减插件 9 起默认打开，以前写的 android.r8.optimizedShrinking 它不认，一起清掉
  node -e '
    const fs = require("node:fs");
    const [proj, agp, gradle] = process.argv.slice(1);
    const { minSdk } = require("./tools/native/game.cjs").android;
    const edit = (file, fn) => fs.writeFileSync(`${proj}/${file}`, fn(fs.readFileSync(`${proj}/${file}`, "utf8")));
    edit("build.gradle", (s) => s.replace(/com\.android\.tools\.build:gradle:[\d.]+/, `com.android.tools.build:gradle:${agp}`));
    edit("gradle/wrapper/gradle-wrapper.properties", (s) => s.replace(/gradle-[\d.]+-bin/, `gradle-${gradle}-bin`));
    edit("gradle.properties", (s) => {
      const own = s.replace(/^PROP_MIN_SDK_VERSION=.*$/m, `PROP_MIN_SDK_VERSION=${minSdk}`).replace(/^android\.r8\..*$/gm, "");
      return `${own.trimEnd()}\nandroid.r8.proguardAndroidTxt.disallowed=false\nandroid.r8.strictFullModeForKeepRules=false\n`;
    });
  ' "$proj" "$AGP" "$GRADLE"
  case "$mode" in
    project) echo "Gradle 工程：$proj" ;;
    apk) (cd "$proj" && ./gradlew assembleDebug) && echo "✓ apk：$(find "$proj" -name '*.apk' -path '*debug*' | head -1)" ;;
    measure)
      # Compiled like the store's (R8, no debug checks), Google's test ad units, debug key: for frame rate, memory and start-up time (docs/05 §6)
      (cd "$proj" && ./gradlew assembleRelease) || die "The release APK did not compile"
      echo "✓ apk: $(find "$proj" -name '*.apk' -path '*release*' | head -1) (release build, test ad units, debug key: never for a store)" ;;
    aab)
      # Signing: this game's key (KEY_PROPS) handed over under names only app/build.gradle knows. RELEASE_ values in ~/.gradle are ignored
      local aab sha kt release
      # 先清掉上次的 AAB：只认这次打出来的那一个，不会拿到旧包
      find "$proj" -path '*/outputs/bundle/release/*.aab' -delete 2>/dev/null || true
      (cd "$proj" && ./gradlew bundleRelease -PGAME_KEY_STORE_FILE="$(key_prop RELEASE_STORE_FILE)" \
        -PGAME_KEY_STORE_PASSWORD="$(key_prop RELEASE_STORE_PASSWORD)" -PGAME_KEY_ALIAS="$(key_prop RELEASE_KEY_ALIAS)" \
        -PGAME_KEY_PASSWORD="$(key_prop RELEASE_KEY_PASSWORD)") || die "AAB 编译失败"
      aab="$(find "$proj" -path '*/outputs/bundle/release/*.aab')"
      [ -n "$aab" ] || die "没找到打好的 AAB"
      [ "$(printf '%s\n' "$aab" | wc -l | tr -d ' ')" = 1 ] || die "这次打出了不止一个 AAB，不知道传哪个：$(printf '%s' "$aab" | tr '\n' ' ')"
      kt="$(find_keytool)"
      "$kt" -printcert -rfc -jarfile "$aab" 2>/dev/null | grep -q -- '-----BEGIN CERTIFICATE-----' || die "${aab} 没有签名（检查 ${KEY_PROPS}）"
      sha="$("$kt" -printcert -jarfile "$aab" 2>/dev/null | grep -E 'SHA-?256' | head -1 | sed -E 's/.*SHA-?256: *//' || true)"
      release="$("$kt" -list -v -keystore "$(key_prop RELEASE_STORE_FILE)" -storepass "$(key_prop RELEASE_STORE_PASSWORD)" \
        -alias "$(key_prop RELEASE_KEY_ALIAS)" 2>/dev/null | grep -E 'SHA-?256' | head -1 | sed -E 's/.*SHA-?256: *//' || true)"
      [ -n "$release" ] && [ "$release" = "$sha" ] || die "${aab} 不是用本游戏的上传密钥签的（${KEY_PROPS}）"
      android_check_16k "$aab" "$ndk" || die "16 KB 内存页检查没过，这个 AAB 不要传（${aab}）"
      # R8 不能整包保留第三方库（Play 管理中心会提示「请使用 R8 优化」，docs/06 第 4 节）：查合并后的规则
      local r8cfg broad
      r8cfg="$(find "$proj/build" -path '*/outputs/mapping/release/configuration.txt' | head -1)"
      [ -n "$r8cfg" ] || die "没找到 R8 合并后的规则（outputs/mapping/release/configuration.txt）"
      broad="$(grep -E '^-keep[a-z,]* (public )?class (com\.google|com\.android|androidx|google\.[a-z]+)\.\*\* *\{' "$r8cfg" || true)"
      [ -z "$broad" ] || die "R8 规则里还有整包保留，这个 AAB 不要传：${broad}"
      echo "✓ R8：没有整包保留 Google / androidx 库的规则"
      # 带 Firebase 时：把引擎带符号的 .so 传给 Crashlytics（C++ 崩溃堆栈才看得懂；Java 的混淆表 bundleRelease 已经自动传了）
      if grep -q '^def GAME_FIREBASE = true' "$CLIENT/native/engine/android/app/build.gradle"; then
        (cd "$proj" && ./gradlew uploadCrashlyticsSymbolFileRelease) \
          || echo "! 引擎符号没传给 Crashlytics（不挡上架）；之后在 ${proj} 里补传：./gradlew uploadCrashlyticsSymbolFileRelease"
      fi
      store_audit "$aab"
      echo "✓ aab：${aab}（已用上传密钥签名、真实广告位；传到 Google Play Console）"
      echo "  After the upload note it, or the next package cannot be checked: ./run.sh upload-note android"
      # 签名证书指纹：和 Play Console「应用完整性」里的上传密钥证书对一下（~/.gradle 的签名设置是全局的，别的游戏的密钥也可能串进来）
      echo "  签名证书 SHA-256：${sha:-（没读出来）}" ;;
    *) die "未知的 Android 产物" ;;
  esac
}
# A successful choice builds exactly once; returning from a submenu runs nothing.
read_choice() {
  printf '请输入编号：'
  IFS= read -r choice || exit 0
}

while :; do
  printf '%s\n' '打包平台' '2 iOS' '3 Android' '4 网页版' '0 退出'
  read_choice
  case "$choice" in
    2)
      while :; do
        printf '%s\n' 'iOS 产物' '1 Xcode 工程' '2 模拟器 App' '3 未签名真机 App' '4 IPA' '5 签名的测试包（装手机：./run.sh phone-install）' '6 上传 App Store Connect（上一次的 IPA）' '0 返回'
        read_choice
        case "$choice" in
          1) ios_build; exit ;;
          2) ios_build sim; exit ;;
          3) ios_build dev; exit ;;
          4) ios_build ipa; exit ;;
          5) ios_build phone; exit ;;
          6) ios_upload; exit ;;
          0) break ;;
          *) echo '请输入 0 至 6。' ;;
        esac
      done ;;
    3)
      while :; do
        printf '%s\n' 'Android 产物' '1 APK' '2 AAB' '3 Gradle 工程' '4 测速用 APK（按上架方式编译、测试广告、debug 签名）' '0 返回'
        read_choice
        case "$choice" in
          1) android_build apk; exit ;;
          2) android_build aab; exit ;;
          3) android_build project; exit ;;
          4) android_build measure; exit ;;
          0) break ;;
          *) echo '请输入 0 至 4。' ;;
        esac
      done ;;
    4) cocos_build web-mobile; break ;;
    0) exit 0 ;;
    *) echo '请输入 0 至 4。' ;;
  esac
done
