#!/bin/bash
# WHISPER.CPP FOR LANES: what writes up recordings from the iPhone on this Mac.
#
# Long voice notes and meetings recorded on the phone are written up here, by
# whisper.cpp, and filed into the vault (src/main/recordings.ts). This sets it
# up once, and is safe to run again:
#
#   1. whisper.cpp from Homebrew (`whisper-cli`), unless it is there already;
#   2. the speech model, Whisper large-v3 turbo (about 1.6 GB), and the small
#      silence model that keeps it from writing words into quiet stretches,
#      into Lanes' own folder (~/Library/Application Support/lanes/whisper),
#      a download picked up where it stopped if it is cut off;
#   3. a test: a sentence said by the Mac's own voice, written up — so the
#      first real recording does not wait for the model to load the first time.
#
#   bash build/whisper.sh            set up, and test
#   bash build/whisper.sh status     what is there, nothing changed
#
# Nothing of the recordings leaves the Mac: the downloads are the program and
# the models, from Homebrew and Hugging Face, and nothing else.
set -euo pipefail

DIR="${LANES_WHISPER_DIR:-$HOME/Library/Application Support/lanes/whisper}"
MODEL="ggml-large-v3-turbo.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$MODEL"
MODEL_MIN=1500000000
VAD="ggml-silero-v6.2.0.bin"
VAD_URL="https://huggingface.co/ggml-org/whisper-vad/resolve/main/$VAD"
VAD_MIN=500000

cli() {
  for c in "$(command -v whisper-cli 2>/dev/null || true)" /opt/homebrew/bin/whisper-cli /usr/local/bin/whisper-cli; do
    if [ -n "$c" ] && [ -x "$c" ]; then echo "$c"; return 0; fi
  done
  return 1
}

size() { stat -f%z "$1" 2>/dev/null || stat -c%s "$1" 2>/dev/null || echo 0; }

status() {
  if c="$(cli)"; then echo "whisper-cli: $c"; else echo "whisper-cli: not installed"; fi
  for f in "$MODEL" "$VAD"; do
    if [ -f "$DIR/$f" ]; then
      b=$(size "$DIR/$f")
      # The silence model is under a megabyte: in KB, so it does not read as empty.
      if [ "$b" -ge 1048576 ]; then echo "$f: $((b / 1048576)) MB"; else echo "$f: $((b / 1024)) KB"; fi
    else
      echo "$f: not there"
    fi
  done
}

if [ "${1:-}" = "status" ]; then
  status
  exit 0
fi

if ! cli >/dev/null; then
  command -v brew >/dev/null 2>&1 || { echo "Homebrew is not installed: see https://brew.sh" >&2; exit 1; }
  echo "Installing whisper.cpp from Homebrew…"
  brew install whisper-cpp
fi
CLI="$(cli)"

mkdir -p "$DIR"
fetch() { # url, file, smallest size it can be
  local url="$1" file="$2" min="$3"
  if [ -f "$file" ] && [ "$(size "$file")" -ge "$min" ]; then
    echo "Already there: $(basename "$file")"
    return 0
  fi
  echo "Downloading $(basename "$file")…"
  curl -fL --retry 5 --retry-delay 3 -C - -o "$file.part" "$url"
  if [ "$(size "$file.part")" -lt "$min" ]; then
    echo "The download of $(basename "$file") came out too small; run this again to go on with it." >&2
    exit 1
  fi
  mv "$file.part" "$file"
}
fetch "$MODEL_URL" "$DIR/$MODEL" "$MODEL_MIN"
fetch "$VAD_URL" "$DIR/$VAD" "$VAD_MIN"

# The test: the Mac says a sentence, and whisper.cpp writes it up.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
say -o "$TMP/test.aiff" "Lanes writes up what you record on your phone."
afconvert -f WAVE -d LEI16@16000 -c 1 "$TMP/test.aiff" "$TMP/test.wav"
echo "Testing (the first load of the model can take a minute)…"
"$CLI" -m "$DIR/$MODEL" -f "$TMP/test.wav" -l en -np -nt --vad -vm "$DIR/$VAD" 2>/dev/null | tee "$TMP/out.txt"
if grep -qi "phone" "$TMP/out.txt"; then
  echo "whisper.cpp works. In Lanes: Settings → iPhone → Recordings → Check again."
else
  echo "whisper.cpp ran, but did not write the test sentence back. Run it again, or look at: $CLI -m \"$DIR/$MODEL\" -f $TMP/test.wav" >&2
  exit 1
fi
