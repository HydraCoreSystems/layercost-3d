#!/usr/bin/env bash
# The iOS Simulator pass. Boots one simulator per Apple screenshot size, installs the app built from
# production code, runs e2e/ios-layercost-pass.yaml, keeps every image, and refuses an image that is not
# the exact pixel size Apple asks for. LayerCost exact screens only: no seeded data, no
# harness, no typed plan prices, and no sample money presented as real.
#
# Usage: bash e2e/ios-run.sh path/to/App.app
# Needs macOS with Xcode and Maestro on PATH.
set -uo pipefail
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DISABLE_UPDATE_CHECK=true

# macOS carries no GNU timeout. Kill the whole process group, not only the launcher,
# so a hung simulator or Maestro driver cannot turn the run blind again.
run_with_timeout() {
  local seconds="$1"
  shift
  python3 - "$seconds" "$@" <<'PYEOF'
import os, signal, subprocess, sys
seconds = int(sys.argv[1])
proc = subprocess.Popen(sys.argv[2:], start_new_session=True)
try:
    sys.exit(proc.wait(timeout=seconds))
except subprocess.TimeoutExpired:
    print(f"TIMEOUT after {seconds}s: {' '.join(sys.argv[2:])}", flush=True)
    os.killpg(proc.pid, signal.SIGTERM)
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()
    sys.exit(124)
PYEOF
}
stamp() { echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*" | tee -a "$OUT/run.txt"; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="${1:-}"
LABEL="${LABEL:-rehearsal}"
COMMIT="${EXPECTED_COMMIT:-unknown}"
OUT="$ROOT/shots/ios-$LABEL"

if [ -z "$APP" ] || [ ! -d "$APP" ]; then
  echo "No built app at '$APP'. Pass the .app path." >&2
  exit 2
fi
mkdir -p "$OUT"

{
  echo "iOS Simulator pass"
  echo "label $LABEL"
  echo "commit $COMMIT"
  echo "app $APP"
  echo "started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo
} > "$OUT/run.txt"

# name:width:height, from the Apple screenshot specifications in the fire package.
# The workflow devices input arrives as SIMULATOR_DEVICES. Default all keeps the
# proved three size pass. max-ipad runs only the two sizes a final rerun still owes.
case "${SIMULATOR_DEVICES:-all}" in
  all)
    DEVICES=(
      "iPhone 16 Pro:1206:2622"
      "iPhone 16 Pro Max:1320:2868"
      "iPad Pro 13-inch (M4):2064:2752"
    )
    ;;
  max-ipad)
    DEVICES=(
      "iPhone 16 Pro Max:1320:2868"
      "iPad Pro 13-inch (M4):2064:2752"
    )
    ;;
  *)
    echo "SIMULATOR_DEVICES must be all or max-ipad, got '${SIMULATOR_DEVICES}'." >&2
    exit 2
    ;;
esac
echo "devices ${SIMULATOR_DEVICES:-all}: ${DEVICES[*]}" | tee -a "$OUT/run.txt"

fail=0
for entry in "${DEVICES[@]}"; do
  IFS=':' read -r NAME W H <<< "$entry"
  slug="$(printf '%s' "$NAME" | tr ' A-Z' '-a-z' | tr -cd 'a-z0-9-')"
  dir="$OUT/$slug"
  mkdir -p "$dir"
  UDID="$(xcrun simctl list devices available | grep -F "$NAME (" | head -n 1 | sed -E 's/.*\(([0-9A-Fa-f-]{36})\).*/\1/')"
  if [ -z "$UDID" ]; then
    echo "MISSING $NAME: this runner has no $NAME simulator. Nothing was rendered for $W x $H." | tee -a "$OUT/run.txt"
    fail=1
    continue
  fi
  echo "== $NAME $UDID expected $W x $H" | tee -a "$OUT/run.txt"

  stamp "boot $NAME"
  xcrun simctl boot "$UDID" >/dev/null 2>&1 || true
  if ! run_with_timeout 900 xcrun simctl bootstatus "$UDID" -b 2>&1 | tee -a "$OUT/run.txt"; then
    echo "BOOT FAILED $NAME" | tee -a "$OUT/run.txt"; fail=1; break
  fi
  stamp "install $NAME"
  run_with_timeout 600 xcrun simctl install "$UDID" "$APP" 2>&1 | tee -a "$OUT/run.txt"
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then echo "INSTALL FAILED $NAME" | tee -a "$OUT/run.txt"; fail=1; break; fi
  # A clean, honest status bar, light appearance, and the standard text size.
  xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4 >/dev/null 2>&1 || true
  xcrun simctl ui "$UDID" appearance light >/dev/null 2>&1 || true
  xcrun simctl ui "$UDID" content_size medium >/dev/null 2>&1 || true

  # --device is a Maestro global option and must come before the test subcommand.
  # Run 49060365212 put it after test; Maestro exited 2 before touching the app on
  # all three simulators. Current Maestro keeps takeScreenshot frames under its test
  # output directory, so name that directory and collect recursively below.
  stamp "flow $NAME"
  mkdir -p "$dir/maestro"
  ( cd "$dir" && run_with_timeout 1500 maestro --device "$UDID" test --test-output-dir "$dir/maestro" "$ROOT/e2e/ios-layercost-pass.yaml" ) 2>&1 | tee -a "$OUT/run.txt"
  status=${PIPESTATUS[0]}
  flow_failed=0
  if [ "$status" -ne 0 ]; then
    echo "FLOW FAILED $NAME, exit $status. Read run.txt and the maestro folder." | tee -a "$OUT/run.txt"
    fail=1
    flow_failed=1
  fi
  stamp "flow done $NAME exit $status"

  shots=0
  while IFS= read -r -d '' f; do
    base="$(basename "$f")"
    [ -e "$dir/$slug-$base" ] || cp "$f" "$dir/$slug-$base"
  done < <(find "$dir" -type f -name 'shot-*.png' -print0)
  for f in "$dir"/"$slug"-shot-*.png; do [ -e "$f" ] && shots=$((shots + 1)); done
  echo "$NAME flow screenshots: $shots, expected 8" | tee -a "$OUT/run.txt"
  if [ "$flow_failed" -eq 0 ] && [ "$shots" -ne 8 ]; then
    echo "SHOT COUNT FAIL $NAME" | tee -a "$OUT/run.txt"; fail=1; flow_failed=1
  fi

  # Larger text, then a fresh launch and a frame, so a desk can see the layout hold or break.
  xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large >/dev/null 2>&1 || true
  xcrun simctl terminate "$UDID" com.layercost3d.app >/dev/null 2>&1 || true
  if xcrun simctl launch "$UDID" com.layercost3d.app >> "$OUT/run.txt" 2>&1; then
    # A Skrybix run caught a modal title screen at 6 seconds on a slow runner; LayerCost splash also lifts itself.
    sleep 20
    xcrun simctl io "$UDID" screenshot "$dir/$slug-large-text.png" >> "$OUT/run.txt" 2>&1 || true
  else
    echo "LARGE TEXT LAUNCH FAILED $NAME" | tee -a "$OUT/run.txt"
    fail=1
  fi
  xcrun simctl ui "$UDID" content_size medium >/dev/null 2>&1 || true

  # Every image must be exactly the size Apple asks for, or it is not a store image.
  count=0
  for f in "$dir"/*.png; do
    [ -e "$f" ] || continue
    count=$((count + 1))
    dims="$(sips -g pixelWidth -g pixelHeight "$f" 2>/dev/null | awk '/pixelWidth/{w=$2}/pixelHeight/{h=$2}END{print w" "h}')"
    pw="${dims%% *}"
    ph="${dims##* }"
    if [ "$pw" != "$W" ] || [ "$ph" != "$H" ]; then
      echo "SIZE FAIL $(basename "$f") is ${pw}x${ph}, expected ${W}x${H}" | tee -a "$OUT/run.txt"
      fail=1
    fi
  done
  echo "$NAME images: $count at $W x $H" | tee -a "$OUT/run.txt"

  xcrun simctl status_bar "$UDID" clear >/dev/null 2>&1 || true
  xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
  # A failed flow means this pass cannot be clean, and fail stays set. A Skrybix run
  # stopped after a Maestro settle hang on Pro Max and iPad was never reached,
  # wasting the build. Keep this device's evidence and still run the remaining
  # selected sizes; each simulator is independent.
  if [ "${flow_failed:-0}" -ne 0 ]; then
    echo "Flow failed on $NAME. Continuing with any remaining selected sizes." | tee -a "$OUT/run.txt"
  fi
done

echo "finished $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$OUT/run.txt"
if [ "$fail" -ne 0 ]; then
  echo "The pass is not clean. Read $OUT/run.txt." >&2
  exit 1
fi
echo "Every requested size rendered. Images are in $OUT."
