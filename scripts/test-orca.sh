#!/usr/bin/env bash
set -euo pipefail
orca_cli="${ORCA_CLI_COMMAND:-orca}"
if [[ -z "${ORCA_CLI_COMMAND:-}" && "$(uname -s)" == Linux ]]; then
  orca_cli=orca-ide
fi
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
cp -R dist/plugin/. "$scratch/"
cp tests/orca-sdk.test.mts "$scratch/worker.test.ts"
diff -qr bundle dist/plugin/bundle
"$orca_cli" plugin validate . --json
"$orca_cli" plugin validate dist/plugin --json
"$orca_cli" plugin check dist/plugin --json
"$orca_cli" plugin test "$scratch" --json
