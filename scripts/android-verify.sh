#!/usr/bin/env bash
# AAB check. Usage: android-verify.sh app.aab bundletool.jar
# Fails on a wrong package or version, a debuggable build, a missing billing permission,
# a missing product id in the JS bundle, or a bad signature. Prints no secrets.
set -euo pipefail
AAB="$1"; BT="$2"; W="$(mktemp -d)"; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1: $2"; else echo "FAIL $1: got '$2', want '$3'"; FAIL=1; fi; }
java -jar "$BT" validate --bundle="$AAB" >/dev/null && echo "ok   bundletool validate"
java -jar "$BT" dump manifest --bundle="$AAB" > "$W/m.xml"
attr() { sed -n "s/.*$1=\"\([^\"]*\)\".*/\1/p" "$W/m.xml" | sed -n 1p; }
check package "$(attr 'package')" com.layercost3d.app
check versionCode "$(attr 'android:versionCode')" "${EXPECT_VERSION_CODE:-2}"
check versionName "$(attr 'android:versionName')" "${EXPECT_VERSION_NAME:-1.0.0}"
echo "     targetSdk: $(attr 'android:targetSdkVersion')"
if grep -q 'android:debuggable="true"' "$W/m.xml"; then echo "FAIL debuggable"; FAIL=1; else echo "ok   not debuggable"; fi
if grep -q 'com.android.vending.BILLING' "$W/m.xml"; then echo "ok   billing permission"; else echo "FAIL no billing permission"; FAIL=1; fi
for P in CAMERA READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE READ_MEDIA_IMAGES; do if grep -q "android.permission.$P\"" "$W/m.xml"; then echo "FAIL forbidden permission $P (FORBIDDEN)"; FAIL=1; fi; done
echo "     permissions:"; { grep -o 'uses-permission[^>]*android:name="[^"]*"' "$W/m.xml" || true; } | sed 's/.*android:name="/       /; s/"$//'
unzip -q -o "$AAB" base/assets/index.android.bundle -d "$W"
for ID in pro_lifetime studio_monthly studio_annual; do
  if grep -a -q "com.layercost3d.app.$ID" "$W/base/assets/index.android.bundle"; then echo "ok   product id $ID"; else echo "FAIL product id $ID missing"; FAIL=1; fi
done
if jarsigner -verify "$AAB" > "$W/sig.txt" 2>&1 && grep -q "jar verified" "$W/sig.txt"; then echo "ok   signature verified"; else echo "FAIL signature"; FAIL=1; fi
keytool -printcert -jarfile "$AAB" > "$W/cert.txt"
grep -E "Owner:|SHA1:|SHA256:" "$W/cert.txt" || true
if [ -n "${EXPECT_SHA1:-}" ]; then
  check "upload key SHA1" "$(sed -n 's/.*SHA1: *//p' "$W/cert.txt" | sed -n 1p | tr -d '[:space:]')" "$EXPECT_SHA1"
fi
echo "size: $(stat -c %s "$AAB") bytes"
echo "sha256: $(sha256sum "$AAB" | cut -d' ' -f1)"
[ "$FAIL" = 0 ] && echo "AAB CHECK: PASS" || { echo "AAB CHECK: FAIL"; exit 1; }
