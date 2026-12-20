#!/usr/bin/env bash
# Local CLI build. Never commit signing files. Use a dedicated key per product.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17 installation}"
: "${TKUE_SIGNING_DIR:?Set TKUE_SIGNING_DIR outside this repository}"
export PATH="$JAVA_HOME/bin:$PATH"
bt="$ANDROID_HOME/build-tools/36.0.0"
platform="$ANDROID_HOME/platforms/android-36/android.jar"
[[ -f "$platform" && -d "$bt" && "$TKUE_SIGNING_DIR" = /* ]]
mkdir -p -m 700 "$TKUE_SIGNING_DIR" dist
keydir="$(cd "$TKUE_SIGNING_DIR" && pwd -P)"
[[ "$keydir" != "$(cd .. && pwd -P)"* && ! -L "$TKUE_SIGNING_DIR" && -O "$keydir" ]]
work="$(mktemp -d "$keydir/compile.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/gen" "$work/obj" "$work/dex"
"$bt/aapt2" compile --dir res -o "$work/res.zip"
"$bt/aapt2" link --manifest AndroidManifest.xml -I "$platform" --java "$work/gen" -o "$work/app.apk" "$work/res.zip"
find src "$work/gen" -name '*.java' -print0 | xargs -0 javac --release 17 -encoding UTF-8 -classpath "$platform" -d "$work/obj"
jar --create --file "$work/classes.jar" -C "$work/obj" .
"$bt/d8" --release --min-api 33 --lib "$platform" --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q -X "$work/app.apk" classes.dex)
"$bt/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
key="$keydir/identity.p12"
pin="$keydir/signing-local"
[[ ! -L "$key" && ! -L "$pin" ]]
if [[ ! -e "$key" && ! -e "$pin" ]]; then
 (set -C; openssl rand -hex 36 > "$pin")
 keytool -genkeypair -keystore "$key" -storetype PKCS12 -alias tkue -storepass:file "$pin" -keyalg RSA -keysize 3072 -validity 7300 -dname "CN=Tkue Android" >/dev/null
fi
for f in "$key" "$pin";do
 [[ -O "$f" && -f "$f" && ! -L "$f" ]]
 if [[ "$(uname -s)" = Darwin ]];then [[ $(stat -f '%Lp:%l' "$f") = 600:1 ]];else [[ $(stat -c '%a:%h' "$f") = 600:1 ]];fi
done
"$bt/apksigner" sign --ks "$key" --ks-key-alias tkue --ks-pass "file:$pin" --out "$work/TKue.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose "$work/TKue.apk" | grep -E '^Verifies|scheme v[23] '
"$bt/zipalign" -c 4 "$work/TKue.apk"
"$bt/aapt" dump badging "$work/TKue.apk" | grep -E "^(package:|sdkVersion:|targetSdkVersion:|launchable-activity:|uses-permission:)"
cp "$work/TKue.apk" "dist/TKue.apk.$$.tmp"
mv -f "dist/TKue.apk.$$.tmp" dist/TKue.apk
