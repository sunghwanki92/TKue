@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
for %%N in (NODE_PATH NODE_OPTIONS NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED NODE_USE_ENV_PROXY NODE_COMPILE_CACHE) do set "%%N="
set "arch="
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" set "arch=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "arch=arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="AMD64" set "arch=x64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "arch=arm64"
if not defined arch goto damaged
set "dir=runtime\win-%arch%"
if not exist "%dir%\node.exe" goto damaged
if not exist "%dir%\sha256.txt" goto damaged
if not exist "src\setup.mjs" goto damaged
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NonInteractive -NoProfile -Command "$ErrorActionPreference='Stop';$a=(Get-FileHash -Algorithm SHA256 -LiteralPath '%dir%\node.exe').Hash;$b=(Get-Content -Raw -LiteralPath '%dir%\sha256.txt').Trim();if($a -ne $b){exit 1}"
if errorlevel 1 goto damaged
if /i "%~1"=="--classic" goto classic
if /i "%~1"=="--manual" goto manual
"%dir%\node.exe" "src\setup.mjs"
goto done
:manual
"%dir%\node.exe" "src\setup.mjs" --manual
goto done
:classic
"%dir%\node.exe" "src\cli.mjs"
:done
set "result=%errorlevel%"
if not "%result%"=="0" if /i not "%~1"=="--manual" pause
popd
exit /b %result%
:damaged
echo Tkue 시작 파일을 확인할 수 없습니다. 공식 Windows용 ZIP을 새 폴더에 전부 풀어 주세요.
if /i not "%~1"=="--manual" pause
popd
exit /b 1
