#!/bin/bash
# A STAND-IN FOR CURL, FOR READ ALOUD IN AN ELEVENLABS VOICE (checks/read-aloud-eleven.js).
#
# Lanes hands each ElevenLabs request to curl with its config on stdin
# (src/main/voice.ts, src/shared/eleven.ts `curlConfig`). In a check run,
# LANES_CURL points here instead, and nothing leaves the machine: this reads
# the same config, answers as ElevenLabs would, writes the answer where the
# config says, and prints the status, as `write-out = "%{http_code}"` asks.
#
#   the voices          eleven-voices.json
#   a line, voice Echo  the config it was given, so the check can read what
#                       would have been sent (and that the key is in it)
#   a line, voice Spent 401, "quota_exceeded"
#   a line that says     422, as ElevenLabs refuses a request it cannot take
#   "Unprocessable line"
#   a line that says     429 system_busy the first time it is asked, then the
#   "Busy once"          tone, as a moment's trouble clears (10 Dec)
#   a line that says     429 too_many_concurrent_requests, every time; each try
#   "Always busy"        is counted in $TMPDIR/lanes-eleven-tries-<words>
#   any other line      eleven-tone.mp3, a second of tone, after a moment
#   a wrong key         401
#   anywhere else       nothing, status 0, as a refused connection
here="$(cd "$(dirname "$0")" && pwd)"
conf="$(cat)"
val() { printf '%s\n' "$conf" | sed -n "s/^$1 = \"\(.*\)\"\$/\1/p" | head -1; }
url="$(val url)"
out="$(val output)"
case "$conf" in
  *'header = "xi-api-key: sk_lanes_check_0123456789abcdef"'*) ;;
  *)
    printf '{"detail":{"status":"invalid_api_key","message":"Invalid API key"}}' > "$out"
    printf 401
    exit 0
    ;;
esac
case "$url" in
  https://api.elevenlabs.io/v2/voices*)
    cat "$here/eleven-voices.json" > "$out"
    printf 200
    ;;
  https://api.elevenlabs.io/v1/text-to-speech/EchoConfig*)
    printf '%s' "$conf" > "$out"
    printf 200
    ;;
  https://api.elevenlabs.io/v1/text-to-speech/NoCredits*)
    printf '{"detail":{"status":"quota_exceeded","message":"This request exceeds your quota of 10000."}}' > "$out"
    printf 401
    ;;
  https://api.elevenlabs.io/v1/text-to-speech/*)
    case "$conf" in
      *'Unprocessable line'*)
        printf '{"detail":[{"type":"literal_error","loc":["body","model_id"],"msg":"Input should be a known model","input":"eleven_v9"}]}' > "$out"
        printf 422
        exit 0
        ;;
    esac
    # One mark per line's words, so "once" is once for each line.
    words="$(printf '%s\n' "$conf" | grep '^data-binary' | cksum | cut -d' ' -f1)"
    tries="${TMPDIR:-/tmp}/lanes-eleven-tries-$words"
    case "$conf" in
      *'Busy once'*)
        if [ ! -e "$tries" ]; then
          printf x > "$tries"
          printf '{"detail":{"status":"system_busy","message":"Our services are experiencing high traffic."}}' > "$out"
          printf 429
          exit 0
        fi
        ;;
      *'Always busy'*)
        printf x >> "$tries"
        printf '{"detail":{"status":"too_many_concurrent_requests","message":"Too many concurrent requests."}}' > "$out"
        printf 429
        exit 0
        ;;
    esac
    sleep 0.2
    cp "$here/eleven-tone.mp3" "$out"
    printf 200
    ;;
  *)
    printf 0
    ;;
esac
