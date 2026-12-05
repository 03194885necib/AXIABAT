#!/usr/bin/env bash
# Lance les tests des règles Firestore/Storage dans l'émulateur (Java requis).
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v java >/dev/null 2>&1; then
  J=$(ls -d /nix/store/*-openjdk-21* 2>/dev/null | head -1 || true)
  if [ -z "${J}" ]; then
    echo "Java introuvable (OpenJDK 21 requis)." >&2
    exit 1
  fi
  export JAVA_HOME="$J" PATH="$J/bin:$PATH"
fi
npx --no-install firebase emulators:exec \
  --config firebase.rules-emulator.json \
  --only firestore,storage \
  --project demo-axiabat \
  "node scripts/test-rules.cjs"
