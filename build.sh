#!/usr/bin/env bash
set -euo pipefail

if ! command -v gradle >/dev/null 2>&1; then
  echo "Gradle не найден. Установи Gradle 8.9 и Android SDK Platform 35, затем повтори запуск." >&2
  exit 1
fi

gradle --version
gradle assembleDebug
printf '\nAPK создан: %s\n' "$(pwd)/app/build/outputs/apk/debug/app-debug.apk"
