@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
node -e "const [v,m]=process.versions.node.split('.').map(Number);process.exit(v<20||(v===20&&m<19)?1:0)" >nul 2>nul
if errorlevel 1 (
 echo Node.js 20.19 이상이 필요합니다. https://nodejs.org/ 에서 LTS를 설치한 뒤 다시 여세요.
 pause
 popd
 exit /b 1
)
node src\cli.mjs
if errorlevel 1 pause
popd
