#!/usr/bin/env bash
# One-command local start. Requires Node 22+, pnpm, yt-dlp and ffmpeg.
set -euo pipefail

cd "$(dirname "$0")/.."

for tool in node pnpm yt-dlp ffmpeg; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Missing: $tool" >&2
    echo "Install it, then run this script again." >&2
    exit 1
  fi
done

YTDLP_VERSION="$(yt-dlp --version)"
echo "yt-dlp $YTDLP_VERSION"
if ! python3 -c "import sys; v='$YTDLP_VERSION'; sys.exit(0 if tuple(map(int, v.split('.')[:2])) >= (2026, 8) else 1)" 2>/dev/null; then
  echo "Warning: yt-dlp older than 2026.8 may only list 100 playlist entries." >&2
  echo "Upgrade with: python3 -m pip install -U yt-dlp" >&2
fi

echo "Installing dependencies..."
pnpm install --frozen-lockfile

echo "Starting API on :3000 and web on :5173"
echo "Open http://localhost:5173"
pnpm dev
