#!/bin/bash
set -u
cd -P -- "$(/usr/bin/dirname "$0")" || exit 1
fail() {
  echo "Tkue 시작 파일을 확인할 수 없습니다. 공식 Mac용 ZIP을 새 폴더에 전부 풀어 주세요."
  if [ -t 0 ]; then read -r -p "엔터를 눌러 닫기 " || true; fi
  exit 1
}
unset NODE_OPTIONS NODE_PATH NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED NODE_USE_ENV_PROXY NODE_COMPILE_CACHE
case "$(/usr/bin/uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) fail ;;
esac
dir="runtime/darwin-$ARCH"
[ -f "$dir/sha256.txt" ] && [ -x "$dir/node" ] && [ -f src/setup.mjs ] || fail
actual="$(/usr/bin/shasum -a 256 "$dir/node" | /usr/bin/cut -d ' ' -f 1)" || fail
[[ "$actual" =~ ^[0-9a-f]{64}$ ]] && [ "$actual" = "$(<"$dir/sha256.txt")" ] || fail
export PATH="$PWD/$dir:$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
case "${1:-}" in
  --classic) exec "$dir/node" src/cli.mjs ;;
  --manual) exec "$dir/node" src/setup.mjs --manual ;;
  *) exec "$dir/node" src/setup.mjs ;;
esac
