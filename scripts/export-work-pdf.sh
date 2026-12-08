#!/bin/sh
# Re-export the one-page PDF of /work from work.html's print styles (US Letter).
# Run after editing work.html, then check it is still one page: `mdls -name kMDItemNumberOfPages work/fat-tail-ads.pdf`.
set -e
cd "$(dirname "$0")/.."
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
  --no-pdf-header-footer --virtual-time-budget=8000 \
  --print-to-pdf="$PWD/work/fat-tail-ads.pdf" "file://$PWD/work.html"
