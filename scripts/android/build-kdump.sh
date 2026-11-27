#!/bin/zsh
# Rebuild scripts/android/kdump.dex from KDump.java (the no-idle screen reader the TikTok
# scripts push to the emulator). Run it after editing KDump.java and commit the .dex: the
# launchd jobs only push the committed file, so they need no Java toolchain.
set -euo pipefail
here=${0:A:h}
sdk=${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}
platform=$(ls -d $sdk/platforms/android-* | sort -V | head -1)
buildtools=$(ls -d $sdk/build-tools/* | sort -V | tail -1)
out=$(mktemp -d)
trap 'rm -rf $out' EXIT
javac --release 11 -cp $platform/android.jar -d $out $here/KDump.java
$buildtools/d8 --min-api 30 --output $out $out/KDump.class
cp $out/classes.dex $here/kdump.dex
echo "✓ $here/kdump.dex ($(wc -c < $here/kdump.dex | tr -d ' ') bytes)"
