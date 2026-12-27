#!/usr/bin/env bash
# Собрать «навигатор» для scripts/android-revive.mjs — без Gradle: в нём один экран.
#
#   bash scripts/android/navigator/build.sh <куда.apk>
#
# Нужны ANDROID_HOME и javac: на машине GitHub есть и то, и другое.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
out="$(realpath -m "$1")"
tmp="$(mktemp -d)"
newest() { ls "$ANDROID_HOME/$1" | grep -E "$2" | sort -V | tail -1; }
tools="$ANDROID_HOME/build-tools/$(newest build-tools '^[0-9.]+$')"
android="$ANDROID_HOME/platforms/$(newest platforms '^android-[0-9]+$')/android.jar"

"$tools/aapt2" link -I "$android" --manifest "$here/AndroidManifest.xml" --min-sdk-version 28 --target-sdk-version 29 -o "$tmp/bare.apk"
javac --release 8 -cp "$android" -d "$tmp" "$here/Main.java"
"$tools/d8" --release --lib "$android" --min-api 28 --output "$tmp" "$tmp"/uz/walk/navigator/*.class
(cd "$tmp" && zip -q bare.apk classes.dex)
"$tools/zipalign" -f 4 "$tmp/bare.apk" "$tmp/aligned.apk"
# Ключ живёт столько же, сколько эта машина: телефону всё равно, чей он, лишь бы был.
keytool -genkeypair -keystore "$tmp/key.jks" -storepass navigator -alias walk -dname CN=walk -keyalg RSA -validity 30
"$tools/apksigner" sign --ks "$tmp/key.jks" --ks-pass pass:navigator --out "$out" "$tmp/aligned.apk"
