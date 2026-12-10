#!/usr/bin/env bash
# Drives the tab-bar QA flows on the iOS simulator or an Android emulator and records the screen.
#
#   motion/qa/run-tab-bar-qa.sh ios     [simulator-udid]   # default: the booted simulator
#   motion/qa/run-tab-bar-qa.sh android [adb-serial]       # default: emulator-5554
#
# Prerequisites: `npm run dev` running on port 8081, Expo Go installed on the device, Maestro on PATH.
# Output: motion/qa/evidence/<platform>-run.{mov|mp4} plus a 24 fps contact sheet of the tab bar.
set -euo pipefail
platform="${1:?ios or android}"
cd "$(dirname "$0")/../.."
flows=motion/qa/maestro
out=motion/qa/evidence
mkdir -p "$out"

case "$platform" in
  ios)
    udid="${2:-booted}"
    app_id=host.exp.Exponent
    xcrun simctl openurl "$udid" "exp://localhost:8081"
    maestro --device "$udid" test -e APP_ID=$app_id "$flows/open-tabs.yaml"
    xcrun simctl io "$udid" recordVideo --codec h264 --force "$out/ios-run.mov" &
    rec=$!
    maestro --device "$udid" test -e APP_ID=$app_id "$flows/tab-transitions.yaml"
    kill -INT "$rec"; wait "$rec" || true
    video="$out/ios-run.mov"; crop_top=0.86
    ;;
  android)
    serial="${2:-emulator-5554}"
    app_id=host.exp.exponent
    adb -s "$serial" shell am start -a android.intent.action.VIEW -d "exp://10.0.2.2:8081" >/dev/null
    echo "Waiting for the Android bundle… dismiss Expo Go's first-run sheet if it appears."
    maestro --device "$serial" test -e APP_ID=$app_id "$flows/open-tabs.yaml"
    adb -s "$serial" shell screenrecord --time-limit 90 /sdcard/tab-bar-qa.mp4 &
    maestro --device "$serial" test -e APP_ID=$app_id "$flows/tab-transitions.yaml"
    adb -s "$serial" shell pkill -INT screenrecord || true
    sleep 3
    adb -s "$serial" pull /sdcard/tab-bar-qa.mp4 "$out/android-run.mp4" >/dev/null
    video="$out/android-run.mp4"; crop_top=0.85
    ;;
  *) echo "unknown platform $platform" >&2; exit 2 ;;
esac

# Per-frame luma difference of the tab-bar strip: one line per moving stretch, so a reviewer can
# see how long every transition took without scrubbing the video.
ffmpeg -v error -y -i "$video" \
  -vf "fps=12,crop=iw:ih*0.14:0:ih*$crop_top,scale=300:-1,signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=$out/$platform-motion.txt" \
  -f null -
python3 - "$out/$platform-motion.txt" <<'EOF'
import re, sys
t = None; rows = []
for line in open(sys.argv[1]):
    m = re.search(r'pts_time:([\d.]+)', line)
    if m: t = float(m.group(1)); continue
    m = re.search(r'YDIF=([\d.]+)', line)
    if m: rows.append((t, float(m.group(1))))
segs = []; cur = None
for t, v in rows:
    if v > 0.5:
        cur = [t, t] if cur is None else [cur[0], t]
    elif cur:
        segs.append(cur); cur = None
if cur: segs.append(cur)
print(f"{len(segs)} transitions; durations (s): {[round(s[1]-s[0]+1/12, 2) for s in segs]}")
EOF
echo "Recording: $video"
