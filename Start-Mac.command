#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'const [v,m]=process.versions.node.split(".").map(Number);process.exit(v<20||(v===20&&m<19)?1:0)'; then
 echo "Node.js 20.19 이상이 필요합니다. https://nodejs.org/ 에서 LTS를 설치한 뒤 다시 여세요."
 read -r
 exit 1
fi
node src/cli.mjs || read -r -p "엔터를 눌러 닫기 "
