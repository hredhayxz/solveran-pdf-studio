#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VIDEO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$VIDEO_DIR"

mkdir -p out/qa-frames

echo "=== 1/3 Typechecking Remotion project ==="
npx tsc --noEmit

echo "=== 2/3 Rendering 1920x1080 30fps H.264 master from Remotion ==="
npx remotion render src/index.ts SolveranBanglaExplainer out/raw-render.mp4 \
  --codec=h264 \
  --crf=17 \
  --pixel-format=yuv420p \
  --audio-codec=aac \
  --audio-bitrate=256k \
  --every-nth-frame=1

echo "=== 3/3 Two-pass EBU R128 broadcast loudness normalization (-14 LUFS, -1.5 dBTP, 48 kHz AAC, +faststart) ==="
LOUD_JSON=$(ffmpeg -hide_banner -i out/raw-render.mp4 -af "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1 | awk '/^\{$/, /^\}$/')

MEASURED_I=$(echo "$LOUD_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['input_i'])")
MEASURED_TP=$(echo "$LOUD_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['input_tp'])")
MEASURED_LRA=$(echo "$LOUD_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['input_lra'])")
MEASURED_THRESH=$(echo "$LOUD_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['input_thresh'])")
TARGET_OFFSET=$(echo "$LOUD_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['target_offset'])")

echo "  Pass-1 measured loudness: I=${MEASURED_I} LUFS, TP=${MEASURED_TP} dBTP, LRA=${MEASURED_LRA}"

ffmpeg -y -v error -i out/raw-render.mp4 \
  -vf "format=yuv420p" \
  -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -color_range tv -fps_mode cfr -r 30 \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${MEASURED_I}:measured_TP=${MEASURED_TP}:measured_LRA=${MEASURED_LRA}:measured_thresh=${MEASURED_THRESH}:offset=${TARGET_OFFSET}:linear=true,aresample=48000" \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -shortest \
  -movflags +faststart \
  out/solveran-pdf-studio-bangla-explainer.mp4

echo "=== Master render complete: video/out/solveran-pdf-studio-bangla-explainer.mp4 ==="
