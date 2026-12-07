#!/bin/bash
# Puts one Lanes.app in the place of another: an update, installed.
#
#   bash build/swap.sh <new.app> <installed.app> [--wait <pid>] [--reopen] [--staged <dir>]
#   bash build/swap.sh <new.app> <installed.app> --stage
#
# Lanes runs it on itself, detached, when you restart into an update or quit
# with one ready (src/main/update.ts) — from a copy outside its bundle, since
# the bundle is what goes — and `build/follow.sh install` runs it by hand.
#
# It waits for the process it is told to (the Lanes that asked) to be gone, and
# then for anything else running out of the installed bundle: a bundle is never
# replaced under a live process, which is how you get an app whose helpers come
# from one build and whose main process from another.
#
# It installs only Lanes, signed as the Lanes it replaces: the same bundle
# identifier, and the same signing authority (or both ad hoc). The new bundle
# is copied beside the old one, into a folder of this run's own, and checked
# whole there, and then two renames put it in place; anything that goes wrong
# before the second leaves the old app where it was, and `--reopen` reopens
# whichever app is there at the end, with a notification when it is not the
# update.
#
# One install of a bundle at a time. The app starts one whenever it quits with
# an update ready, and `follow.sh install` and `npm run install-app`
# (build/refresh.sh) quit it to install one of their own: two at once delete
# each other's copies, and can leave no app at all. So the install runs
# holding a lock beside the bundle, .<name>-install.lock, which refresh.sh
# takes too. The lock is the kernel's, through lockf: it goes with the process
# that held it, however that ends, so there is never a stale one to judge. A
# swap that finds it held touches nothing: it waits for it to be let go, and
# then only reopens, when asked, what the holder put there.
#
# THE COPY, MADE BEFORE THE APP GOES. The copy and its check are the slow
# part — seconds, for a bundle Electron's size — and while they run the app is
# gone and its Dock icon with it, so a click to open it again lands in the
# middle and the update is refused ("opened again before it could be
# replaced"). So the app makes the copy first, with `--stage`, while it is
# still running and saying "Installing the update": that copies the new
# bundle beside the old one, into a folder of its own (.<name>-staged.*),
# checks it whole there, and prints the folder. The install it starts on
# quitting is then told `--staged <folder>` and only renames: it is done a
# moment after the app is gone. A staged folder that is not this bundle's,
# or not a copy of this <new.app>, is not used, and the install copies as it
# always did. Every install removes the folder it was handed; one left by an
# app that never got to its install is removed by the next --stage, an hour
# on.
#
# What it did goes to $LANES_SWAP_LOG (~/Library/Logs/lanes-update.log). For
# checks/swap.mjs: LANES_SWAP_OPEN stands in for `open`, LANES_SWAP_NOTIFY for
# the notification.
set -uo pipefail
PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

FROM="${1:-}"
TO="${2:-}"
shift 2 2>/dev/null || true
WAIT=""
REOPEN=0
STAGE=0
# As given; STAGED is set from it only once it is seen to be a folder --stage
# made for this bundle, so nothing else is ever removed.
STAGED_GIVEN=""
STAGED=""
# Set only when this script runs itself under lockf, holding the lock.
LOCKED=0
while [ $# -gt 0 ]; do
  case "$1" in
    --wait)
      WAIT="${2:-}"
      shift 2 || shift
      ;;
    --reopen)
      REOPEN=1
      shift
      ;;
    --locked)
      LOCKED=1
      shift
      ;;
    --stage)
      STAGE=1
      shift
      ;;
    --staged)
      STAGED_GIVEN="${2:-}"
      shift 2 || shift
      ;;
    *) shift ;;
  esac
done
LOG="${LANES_SWAP_LOG:-$HOME/Library/Logs/lanes-update.log}"
mkdir -p "$(dirname "$LOG")" 2>/dev/null || true

log() { printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >>"$LOG"; }
reopen() {
  [ "$REOPEN" = 1 ] && [ -d "$TO" ] || return 0
  if [ -n "${LANES_SWAP_OPEN:-}" ]; then "$LANES_SWAP_OPEN" "$TO"; else open "$TO"; fi
}
# The copy made before quitting, gone with the install it was for — unless the
# old app was moved into its folder and could not be put back, when it may be
# the only copy of it left.
drop_staged() {
  [ -n "$STAGED" ] && [ -d "$STAGED" ] && [ ! -e "$STAGED/old.app" ] && rm -rf "$STAGED"
  return 0
}
fail() {
  drop_staged
  log "not updated: $1"
  local said="Lanes was not updated: $1"
  if [ -n "${LANES_SWAP_NOTIFY:-}" ]; then
    "$LANES_SWAP_NOTIFY" "$said" >/dev/null 2>&1 || true
  else
    said="${said//\\/\\\\}"
    osascript -e "display notification \"${said//\"/\\\"}\" with title \"Lanes\"" >/dev/null 2>&1 || true
  fi
  reopen
  echo "$said" >&2
  exit 1
}

[ -n "$FROM" ] && [ -n "$TO" ] || fail "usage: swap.sh <new.app> <installed.app> [--wait <pid>] [--reopen] [--staged <dir>] | --stage"
FROM="${FROM%/}"
TO="${TO%/}"
case "$TO" in *.app) ;; *) fail "$TO is not an app bundle" ;; esac
DIR="$(dirname "$TO")"
NAME="$(basename "$TO" .app)"
LOCK="$DIR/.$NAME-install.lock"
# Only a folder --stage makes for this bundle is ever used, or removed.
STAGED_GIVEN="${STAGED_GIVEN%/}"
case "$STAGED_GIVEN" in
  "$DIR/.$NAME-staged."*)
    [ -d "$STAGED_GIVEN" ] && [ "${STAGED_GIVEN#"$DIR/"}" = "$(basename "$STAGED_GIVEN")" ] && STAGED="$STAGED_GIVEN"
    ;;
esac

id_of() { /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist" 2>/dev/null; }
signer() { codesign -dvv "$1" 2>&1 | grep -E '^(Authority|TeamIdentifier|Signature)='; }
# The same app as the one installed, signed the same way: or why not.
unlike() {
  [ -d "$TO" ] || return 1
  if [ -z "$(id_of "$1")" ] || [ "$(id_of "$1")" != "$(id_of "$TO")" ]; then
    echo "$FROM is not the same app as $TO"
  elif [ -z "$(signer "$1")" ] || [ "$(signer "$1")" != "$(signer "$TO")" ]; then
    echo "$FROM is not signed as $TO is"
  else
    return 1
  fi
}

# --stage: the copy, made while the app still runs, and its folder said. Its
# own folder, so nothing else is touched and no lock is needed; nothing is
# said in a notification either, since the install that follows still copies
# for itself when this did not work.
if [ "$STAGE" = 1 ]; then
  unready() {
    [ -n "${WORK:-}" ] && rm -rf "$WORK"
    log "not prepared: $1"
    echo "not prepared: $1" >&2
    exit 1
  }
  [ -d "$FROM/Contents/MacOS" ] || unready "there is no app at $FROM"
  why="$(unlike "$FROM")" && unready "$why"
  find "$DIR" -maxdepth 1 -name ".$NAME-staged.*" -mmin +60 -exec rm -rf {} + 2>/dev/null
  WORK="$(mktemp -d "$DIR/.$NAME-staged.XXXXXX" 2>>"$LOG")" || unready "it could not be copied to $DIR"
  cp -R "$FROM" "$WORK/new.app" 2>>"$LOG" || unready "it could not be copied to $DIR"
  xattr -cr "$WORK/new.app" 2>/dev/null || true
  codesign --verify --strict --deep "$WORK/new.app" 2>>"$LOG" || unready "the copy's signature does not verify"
  printf '%s' "$FROM" >"$WORK/from" || unready "it could not be copied to $DIR"
  echo "$WORK"
  exit 0
fi

# Running out of the installed bundle: its main process or its helpers — not
# this script, which may have been started from inside it. The path is matched
# as it is, not as a pattern: a bundle can be named "Lanes (2).app", and a
# pattern made of that matches nothing. It is matched here, in bash, since a
# grep given it would find itself in the list. And a list that cannot be had
# counts as something running: a bundle is never replaced on a guess.
live() {
  local all
  all="$(ps -axww -o command=)" || return 0
  case "$all" in
    *"$TO/Contents/MacOS/"* | *"$TO/Contents/Frameworks/"*) return 0 ;;
  esac
  return 1
}

# Still running: there, and not a zombie — one that has exited and is only
# waiting for its parent to notice is gone, as far as the bundle is concerned.
alive() { kill -0 "$1" 2>/dev/null && ! ps -o stat= -p "$1" 2>/dev/null | grep -q Z; }

if [ "$LOCKED" = 0 ]; then
  if [ -n "$WAIT" ]; then
    for _ in $(seq 1 600); do
      alive "$WAIT" || break
      sleep 0.2
    done
    alive "$WAIT" && fail "Lanes did not quit"
  fi
  # The rest is the install: this script again, holding the lock.
  again=("$FROM" "$TO" --locked)
  [ "$REOPEN" = 1 ] && again+=(--reopen)
  [ -n "$STAGED" ] && again+=(--staged "$STAGED")
  lockf -s -t 0 "$LOCK" /bin/bash "${BASH_SOURCE[0]}" "${again[@]}"
  ran=$?
  case "$ran" in
    # It ran, and said whatever there was to say.
    0 | 1) exit "$ran" ;;
    # EX_TEMPFAIL: another install of this bundle holds it.
    75) ;;
    *) fail "it could not be installed in $DIR" ;;
  esac
  lockf -s -t 300 "$LOCK" true || fail "another install of $TO did not finish"
  drop_staged
  log "left $TO to the install already under way"
  reopen
  exit 0
fi

# Helpers can trail the main process out by a moment.
for _ in $(seq 1 50); do
  live || break
  sleep 0.2
done
live && fail "Lanes is still running from $TO"

[ -d "$FROM/Contents/MacOS" ] || fail "there is no app at $FROM"
why="$(unlike "$FROM")" && fail "$why"

# What a run cut off part way left beside the bundle — or, from before there
# was a lock, under fixed names. Holding the lock, nothing else is using them;
# but with no app in place, one of them may be the only copy left, so it stays.
if [ -d "$TO" ]; then
  rm -rf "$DIR/.$NAME-swap."* "$DIR/.$NAME-update.app" "$DIR/.$NAME-previous.app"
fi
# The copy made before the app quit, when it is one of this <new.app>, still
# whole and still the same app: checked whole when it was made, a moment ago.
if [ -n "$STAGED" ] && [ -d "$STAGED/new.app/Contents/MacOS" ] && [ ! -e "$STAGED/old.app" ] &&
  [ "$(cat "$STAGED/from" 2>/dev/null)" = "$FROM" ] && ! unlike "$STAGED/new.app" >/dev/null; then
  WORK="$STAGED"
  NEW="$WORK/new.app"
  OLD="$WORK/old.app"
  made="prepared before Lanes quit"
else
  drop_staged
  STAGED=""
  made=""
  # This run's own folder, beside the bundle so that its renames stay on one volume.
  WORK="$(mktemp -d "$DIR/.$NAME-swap.XXXXXX" 2>>"$LOG")" || fail "it could not be copied to $DIR"
  NEW="$WORK/new.app"
  OLD="$WORK/old.app"
  if ! cp -R "$FROM" "$NEW" 2>>"$LOG"; then
    rm -rf "$WORK"
    fail "it could not be copied to $DIR"
  fi
  xattr -cr "$NEW" 2>/dev/null || true
  if ! codesign --verify --strict --deep "$NEW" 2>>"$LOG"; then
    rm -rf "$WORK"
    fail "the copy's signature does not verify"
  fi
fi

# Opened again while it was copied: it stays as it is.
if live; then
  rm -rf "$WORK"
  fail "Lanes was opened again before it could be replaced"
fi
if [ -d "$TO" ] && ! mv "$TO" "$OLD" 2>>"$LOG"; then
  rm -rf "$WORK"
  fail "the old app could not be moved aside"
fi
if ! mv "$NEW" "$TO" 2>>"$LOG"; then
  # The old app goes back first; the folder goes only once it has.
  if [ ! -d "$OLD" ] || mv "$OLD" "$TO" 2>>"$LOG"; then rm -rf "$WORK"; fi
  fail "the update could not be put in place"
fi
rm -rf "$WORK"
log "updated $TO from $FROM${made:+ ($made)}"
reopen
exit 0
