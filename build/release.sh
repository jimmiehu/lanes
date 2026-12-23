#!/bin/bash
# Lanes as a download: signed, notarised disk images that a Mac with macOS 12
# or later opens without a warning. Two of them, one per kind of processor:
# Lanes-<version>-arm64.dmg for Apple Silicon, Lanes-<version>-intel.dmg for
# Intel.
#
#   bash build/release.sh [v<version>]     the release: the tag's source, by
#                                          default v<package.json's version>
#   bash build/release.sh --test [<ref>]   any commit (HEAD unless named), the
#                                          same steps, named …-test-<sha>
#   bash build/release.sh --test --no-notarize
#                                          signs and stops: checks the
#                                          certificate without asking Apple
#   bash build/release.sh --ad-hoc [v<version>]  (or with --test)
#                                          no certificate: signed ad hoc and
#                                          not notarised (see AD HOC below)
#   … --arch arm64 | --arch intel          only that image, with any of these
#
# Run it on the Mac, from either checkout. It builds from a clone of its own in
# the temporary folder, never from the working tree, so the download is exactly
# the tag's source — nothing uncommitted, nothing from node_modules here — and
# a checkout inside Dropbox is no obstacle (see build/pack.sh for why a build
# cannot land there).
#
# The steps: `npm ci` and the build in that clone, once; then, for each kind of
# processor, Electron for it and electron-builder, unsigned (the app's own code
# is JavaScript, so one build serves both, and either kind of Mac makes both);
# then every piece of code in the bundle signed with the Developer ID
# certificate, inside out, with the hardened runtime, a secure timestamp and
# build/entitlements.mac.plist; the app sent to Apple's notary service and the
# ticket stapled to it; the app on a disk image beside an Applications link;
# the image signed, notarised and stapled too; and both checked the way
# Gatekeeper checks a download — the app on the mounted image included. When
# every image has passed, they and their SHA-256s go into $LANES_RELEASE_DIR
# (~/Library/Caches/lanes-release unless set), with the log beside them; if one
# fails, none does.
# No window opens: the image is mounted with -nobrowse, and nothing is run.
#
# It never pushes and never publishes. At the end it prints the `gh release`
# command that would.
#
# ONCE PER MAC, before the first run:
#   - A Developer ID Application certificate in the login keychain. Only the
#     team's Account Holder can make one: Xcode → Settings → Accounts → the
#     team → Manage Certificates… → + → Developer ID Application. Or on
#     developer.apple.com → Certificates → + → Developer ID → Application.
#     With more than one, LANES_RELEASE_IDENTITY names the one to use by its
#     SHA-1 (`security find-identity -p codesigning -v` lists them).
#   - A way into the notary service, the same App Store Connect API key as
#     ios/testflight.sh: ~/.appstoreconnect/private_keys/AuthKey_<key id>.p8
#     and the Issuer ID in ~/.appstoreconnect/issuer_id, or ASC_KEY_PATH,
#     ASC_KEY_ID and ASC_ISSUER_ID. Or a profile stored with
#     `xcrun notarytool store-credentials`, named in LANES_NOTARY_PROFILE.
#
# AD HOC, until there is a certificate. --ad-hoc needs neither the certificate
# nor the key: every piece of code is signed ad hoc, inside out as below, and
# nothing goes to Apple. macOS then opens the download only once its owner
# says so — the first launch stops with "Apple could not verify…", and
# System Settings → Privacy & Security → Open Anyway lets it in, once per
# version. What it must never be is "damaged", which is what macOS says of
# a quarantined app whose signature is missing or broken (and Apple Silicon
# runs no unsigned code at all). So the image is checked as a download: a
# copy marked as downloaded (com.apple.quarantine) is mounted, and the app
# on it must verify strictly; spctl's refusal is expected and only logged.
# No hardened runtime here: with it, an ad-hoc app may load no library that
# is not Apple's, and its own frameworks are not. The release notes it
# writes start with those steps.
#
# For checks/release.mjs: LANES_RELEASE_BUILD names a script that stands in for
# `npm ci`, the build and electron-builder. It is run as
# `bash <script> <source> <out> <arch>`, once for arm64 and once for x64, and
# must leave the app where electron-builder does: <out>/mac-arm64/Lanes.app for
# arm64, <out>/mac/Lanes.app for x64.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git -C "$HERE" rev-parse --show-toplevel 2>/dev/null)" || {
  echo "release: $HERE is not in a git checkout" >&2
  exit 2
}
ENTITLEMENTS="$HERE/entitlements.mac.plist"

USAGE="usage: bash build/release.sh [--ad-hoc] [--arch arm64|intel] [v<version>]
       bash build/release.sh --test [<ref>] [--no-notarize | --ad-hoc] [--arch arm64|intel]"
say() { printf '%s\n' "$*"; }
LOG=""
fail() {
  printf 'release: %s\n' "$*" >&2
  [ -z "$LOG" ] || printf 'release: FAILED: %s\n' "$*" >>"$LOG"
  exit 1
}

TEST=0
NOTARIZE=1
ADHOC=0
ARCHES="arm64 x64"
REF=""
while [ $# -gt 0 ]; do
  case "$1" in
    --test) TEST=1 ;;
    --no-notarize) NOTARIZE=0 ;;
    --ad-hoc) ADHOC=1 ;;
    --arch)
      case "${2:-}" in
        arm64) ARCHES=arm64 ;;
        intel | x64) ARCHES=x64 ;;
        *)
          printf '%s\n' "$USAGE" >&2
          exit 2
          ;;
      esac
      shift
      ;;
    -h | --help)
      say "$USAGE"
      exit 0
      ;;
    -*)
      printf '%s\n' "$USAGE" >&2
      exit 2
      ;;
    *)
      [ -z "$REF" ] || {
        printf '%s\n' "$USAGE" >&2
        exit 2
      }
      REF="$1"
      ;;
  esac
  shift
done
if [ "$ADHOC" = 1 ]; then
  [ "$NOTARIZE" = 1 ] || fail "--ad-hoc is never notarised: leave out --no-notarize"
  NOTARIZE=0
else
  [ "$NOTARIZE" = 1 ] || [ "$TEST" = 1 ] || fail "--no-notarize is for a --test build: a release that is not notarised is one macOS warns about (or --ad-hoc, when there is no certificate yet)"
fi

# --- Everything that can be known before the build, asked first ------------
# A build takes minutes; a missing certificate should not take them to find.

[ "$(uname -s)" = Darwin ] || fail "this runs on a Mac: codesign, the notary service and hdiutil are macOS's"
command -v node >/dev/null || fail "no node on PATH (22.12 or newer builds Lanes)"
command -v npm >/dev/null || fail "no npm on PATH"
for tool in codesign hdiutil spctl ditto shasum xattr; do
  command -v "$tool" >/dev/null || fail "no $tool on PATH (it comes with macOS or Xcode's command line tools: xcode-select --install)"
done
if [ "$ADHOC" = 0 ]; then
  command -v security >/dev/null || fail "no security on PATH (it comes with macOS)"
fi
if [ "$NOTARIZE" = 1 ]; then
  command -v xcrun >/dev/null || fail "no xcrun on PATH (Xcode's command line tools: xcode-select --install)"
  xcrun --find notarytool >/dev/null 2>&1 || fail "xcrun cannot find notarytool: install Xcode, or its command line tools (xcode-select --install)"
  xcrun --find stapler >/dev/null 2>&1 || fail "xcrun cannot find stapler: install Xcode, or its command line tools (xcode-select --install)"
fi
[ -f "$ENTITLEMENTS" ] || fail "no $ENTITLEMENTS"

# The certificate, unless ad hoc.
SHA1=-
SIGNER="ad hoc (no certificate)"
TEAM=""
if [ "$ADHOC" = 0 ]; then
  KNOWN="$(security find-identity -p codesigning -v 2>/dev/null || true)"
  IDS="$(printf '%s\n' "$KNOWN" | grep '"Developer ID Application: ' || true)"
  if [ -n "${LANES_RELEASE_IDENTITY:-}" ]; then
    IDS="$(printf '%s\n' "$IDS" | grep -F -- "$LANES_RELEASE_IDENTITY" || true)"
    [ -n "$IDS" ] || fail "LANES_RELEASE_IDENTITY ($LANES_RELEASE_IDENTITY) is not a Developer ID Application certificate this Mac can sign with"
  fi
  if [ -z "$IDS" ]; then
    fail "no Developer ID Application certificate in this Mac's keychain. Once, as the team's Account Holder:
    Xcode → Settings… → Accounts → your team → Manage Certificates… → + → Developer ID Application
    (or developer.apple.com → Certificates → + → Developer ID → Application, with a request from Keychain Access).
    Then \`security find-identity -p codesigning -v\` lists it, and this runs."
  fi
  if [ "$(printf '%s\n' "$IDS" | wc -l | tr -d ' ')" != 1 ]; then
    fail "more than one Developer ID Application certificate here; name one by its SHA-1 in LANES_RELEASE_IDENTITY:
  $IDS"
  fi
  SHA1="$(printf '%s\n' "$IDS" | awk '{print $2}')"
  SIGNER="$(printf '%s\n' "$IDS" | sed -E 's/^[^"]*"(.*)"[^"]*$/\1/')"
  TEAM="$(printf '%s\n' "$SIGNER" | sed -nE 's/.*\(([A-Z0-9]{10})\)$/\1/p')"
fi

# The way into the notary service: a stored profile, or the API key.
NOTARY=()
NOTARY_SAYS=""
if [ "$NOTARIZE" = 1 ]; then
  if [ -n "${LANES_NOTARY_PROFILE:-}" ]; then
    NOTARY=(--keychain-profile "$LANES_NOTARY_PROFILE")
    NOTARY_SAYS="the stored profile $LANES_NOTARY_PROFILE"
  else
    keys="${ASC_DIR:-$HOME/.appstoreconnect}"
    key_path="${ASC_KEY_PATH:-}"
    if [ -z "$key_path" ]; then
      for k in "$keys"/private_keys/AuthKey_*.p8; do
        if [ -f "$k" ]; then
          key_path="$k"
          break
        fi
      done
    fi
    [ -n "$key_path" ] || fail "no way into Apple's notary service: put the App Store Connect API key at $keys/private_keys/AuthKey_<key id>.p8 and its Issuer ID in $keys/issuer_id (as for ios/testflight.sh), or set ASC_KEY_PATH, ASC_KEY_ID and ASC_ISSUER_ID, or LANES_NOTARY_PROFILE"
    [ -f "$key_path" ] || fail "no key file at $key_path"
    key_id="${ASC_KEY_ID:-$(basename "$key_path" .p8 | sed 's/^AuthKey_//')}"
    issuer="${ASC_ISSUER_ID:-}"
    if [ -z "$issuer" ] && [ -f "$keys/issuer_id" ]; then issuer="$(tr -d '[:space:]' <"$keys/issuer_id")"; fi
    [ -n "$issuer" ] || fail "found the key $key_path but no Issuer ID: put it in $keys/issuer_id, or set ASC_ISSUER_ID"
    NOTARY=(--key "$key_path" --key-id "$key_id" --issuer "$issuer")
    NOTARY_SAYS="the App Store Connect key $key_id"
  fi
fi

# What is built: a tag for a release, any commit for a test.
version_of() { git -C "$ROOT" show "$1:package.json" | node -e 'process.stdout.write(String(JSON.parse(require("fs").readFileSync(0, "utf8")).version))'; }
if [ "$TEST" = 1 ]; then
  REF="${REF:-HEAD}"
  SHA="$(git -C "$ROOT" rev-parse -q --verify "$REF^{commit}")" || fail "$REF is not a commit here"
  VERSION="$(version_of "$SHA")"
  STEM="Lanes-$VERSION-test-$(git -C "$ROOT" rev-parse --short "$SHA")"
  if [ "$REF" = HEAD ] && [ -n "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]; then
    say "release: note — this checkout has uncommitted changes; the build is of the commit, without them"
  fi
else
  if [ -z "$REF" ]; then REF="v$(version_of HEAD)"; fi
  case "$REF" in v*) ;; *) fail "a release is built from its tag, v<version> (or use --test for any commit)" ;; esac
  SHA="$(git -C "$ROOT" rev-parse -q --verify "refs/tags/$REF^{commit}")" ||
    fail "no tag $REF here. scripts/export.sh --update makes it when the version moves; for any other commit, --test"
  VERSION="$(version_of "$SHA")"
  [ "v$VERSION" = "$REF" ] || fail "$REF's package.json says $VERSION"
  STEM="Lanes-$VERSION"
fi

# Where it goes: a real local folder, never a synced one.
OUT="${LANES_RELEASE_DIR:-$HOME/Library/Caches/lanes-release}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd -P)"
case "$OUT/" in
  "$HOME/Library/CloudStorage/"* | "$HOME/Library/Mobile Documents/"*)
    fail "$OUT is in a cloud-synced folder, where codesign cannot sign (the sync's xattrs come back as fast as they are removed). Set LANES_RELEASE_DIR to a local folder."
    ;;
esac
LOG="$OUT/$STEM.log"
# What a download is called says which Mac it is for, in the words people use.
called() { case "$1" in x64) echo intel ;; *) echo "$1" ;; esac; }
for a in $ARCHES; do
  old="$OUT/$STEM-$(called "$a")"
  rm -f "$old.dmg" "$old.dmg.sha256" "$old".notary-*.json
done
: >"$LOG"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/lanes-release.XXXXXX")"
WORK="$(cd "$WORK" && pwd -P)"
MOUNTED=""
cleanup() {
  if [ -n "$MOUNTED" ]; then hdiutil detach -quiet -force "$MOUNTED" >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

say "Lanes $VERSION for download: $(git -C "$ROOT" rev-parse --short "$SHA") ($REF)"
say "  signed as $SIGNER"
if [ "$NOTARIZE" = 1 ]; then
  say "  notarised with $NOTARY_SAYS"
elif [ "$ADHOC" = 1 ]; then
  say "  not notarised: on another Mac it opens once through Privacy & Security → Open Anyway"
else
  say "  not notarised (--no-notarize): macOS will warn about this one on another Mac"
fi
say "  log: $LOG"
{
  echo "Lanes $VERSION, $SHA ($REF), $(date '+%Y-%m-%d %H:%M %Z')"
  echo "signer: $SIGNER ($SHA1), team ${TEAM:-?}"
} >>"$LOG"

# --- The build, in a clone of its own -------------------------------------
say "Building…"
SRC="$WORK/src"
git clone -q --shared --no-checkout "$ROOT" "$SRC" >>"$LOG" 2>&1 || fail "could not clone $ROOT into $SRC"
git -C "$SRC" -c advice.detachedHead=false checkout -q --detach "$SHA" >>"$LOG" 2>&1 || fail "could not check out $SHA"
if [ -z "${LANES_RELEASE_BUILD:-}" ]; then
  (
    cd "$SRC" &&
      npm ci --no-audit --no-fund &&
      npm run build
  ) >>"$LOG" 2>&1 || fail "the build failed: $(tail -5 "$LOG" | tr '\n' ' ')"
fi

# electron-builder makes the app around node_modules/electron/dist
# (electronDist in electron-builder.yml), which `npm ci` filled for this Mac's
# own processor. Electron's own installer fetches the one asked for instead,
# and holds it to the checksums in its package.
make_app() {
  # make_app <arm64|x64>
  if [ -n "${LANES_RELEASE_BUILD:-}" ]; then
    bash "$LANES_RELEASE_BUILD" "$SRC" "$WORK/dist" "$1" >>"$LOG" 2>&1 || fail "the build stand-in failed (log: $LOG)"
  else
    (
      cd "$SRC" &&
        rm -rf node_modules/electron/dist node_modules/electron/path.txt &&
        ELECTRON_INSTALL_PLATFORM=darwin ELECTRON_INSTALL_ARCH="$1" node node_modules/electron/install.js &&
        npx electron-builder --mac dir "--$1" -c.directories.output="$WORK/dist"
    ) >>"$LOG" 2>&1 || fail "the app for $(called "$1") could not be made: $(tail -5 "$LOG" | tr '\n' ' ')"
  fi
  case "$1" in
    arm64) APP="$WORK/dist/mac-arm64/Lanes.app" ;;
    *) APP="$WORK/dist/mac/Lanes.app" ;;
  esac
  [ -d "$APP" ] || fail "the build left no $APP"
}

# --- Signing, inside out ---------------------------------------------------
# Every piece of code in the bundle carries its own signature, made with the
# hardened runtime and a timestamp from Apple, or the notary service refuses
# the lot. A bundle's signature covers what is inside it, so the insides go
# first: loose libraries and programs, the deepest first; then the bundles
# (frameworks, the helper apps), the deepest first; the app last. No --deep:
# it signs what it finds with one set of options, and misses code outside the
# places it looks.

# Mach-O, by its first four bytes: thin 64/32-bit either way round, or a
# universal (fat) file.
macho() {
  case "$(od -An -tx1 -N4 "$1" 2>/dev/null | tr -d ' \n')" in
    cffaedfe | cefaedfe | feedfacf | feedface | cafebabe | bebafeca) return 0 ;;
  esac
  return 1
}
# Every thin 64-bit piece must be for the Mac the image is named for: the
# processor is the four bytes after the first four. (A universal file holds
# both.)
for_arch() {
  # for_arch <arm64|x64>
  local want=0c000001 f kind
  [ "$1" = arm64 ] || want=07000001
  while IFS= read -r f; do
    kind="$(od -An -tx1 -N8 "$f" 2>/dev/null | tr -d ' \n')"
    case "$kind" in
      "cffaedfe$want") ;;
      cffaedfe*) fail "${f#"$WORK"/} is not code for $(called "$1"): the app was made around the wrong Electron" ;;
    esac
  done < <(find "$APP/Contents" -type f)
}
# A bundle's own executable — X.app/Contents/MacOS/X, or
# X.framework/Versions/<v>/X — is signed with its bundle, not on its own.
bundle_main() {
  if [[ "$1" =~ /([^/]+)\.app/Contents/MacOS/([^/]+)$ ]] && [ "${BASH_REMATCH[1]}" = "${BASH_REMATCH[2]}" ]; then return 0; fi
  if [[ "$1" =~ /([^/]+)\.framework/Versions/[^/]+/([^/]+)$ ]] && [ "${BASH_REMATCH[1]}" = "${BASH_REMATCH[2]}" ]; then return 0; fi
  return 1
}
deepest_first() { awk -F/ '{ print NF "\t" $0 }' | sort -t "$(printf '\t')" -k1,1nr -k2,2 | cut -f2-; }
sign() {
  # sign <path> [entitlements]
  local args=(--force --timestamp --options runtime --sign "$SHA1")
  if [ "$ADHOC" = 1 ]; then
    args=(--force --timestamp=none --sign -)
  elif [ -n "${2:-}" ]; then
    args+=(--entitlements "$2")
  fi
  printf 'sign %s\n' "${1#"$WORK"/}" >>"$LOG"
  codesign "${args[@]}" "$1" >>"$LOG" 2>&1 || fail "codesign refused ${1#"$WORK"/} (log: $LOG)"
}

sign_app() {
  local LOOSE BUNDLES SAYS count f b
  xattr -cr "$APP"
  LOOSE="$(find "$APP/Contents" -type f | while IFS= read -r f; do
    if bundle_main "$f"; then continue; fi
    if macho "$f"; then printf '%s\n' "$f"; fi
  done | deepest_first)"
  BUNDLES="$(find "$APP/Contents" -type d \( -name '*.framework' -o -name '*.app' -o -name '*.xpc' -o -name '*.appex' \) | deepest_first)"
  count=0
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    sign "$f"
    count=$((count + 1))
  done <<<"$LOOSE"
  while IFS= read -r b; do
    [ -n "$b" ] || continue
    case "$b" in
      *.framework) sign "$b" ;;
      *) sign "$b" "$ENTITLEMENTS" ;;
    esac
    count=$((count + 1))
  done <<<"$BUNDLES"
  sign "$APP" "$ENTITLEMENTS"
  count=$((count + 1))
  codesign --verify --deep --strict --verbose=2 "$APP" >>"$LOG" 2>&1 || fail "the signed app does not verify (log: $LOG)"
  SAYS="$(codesign -dvv "$APP" 2>&1)"
  printf '%s\n' "$SAYS" >>"$LOG"
  if [ "$ADHOC" = 1 ]; then
    [[ "$SAYS" == *"Signature=adhoc"* ]] || fail "the app is not signed ad hoc (log: $LOG)"
  else
    [[ "$SAYS" == *"Authority=Developer ID Application"* ]] || fail "the app is not signed with a Developer ID (log: $LOG)"
    [[ "$SAYS" == *"(runtime)"* ]] || fail "the app's signature has no hardened runtime (log: $LOG)"
    [[ "$SAYS" == *"Timestamp="* ]] || fail "the app's signature has no secure timestamp (log: $LOG)"
  fi
  say "  $count pieces signed, the app last; it verifies"
}

# --- Notarising ------------------------------------------------------------
field() { node -e 'let j = {}; try { j = JSON.parse(require("fs").readFileSync(0, "utf8")) } catch {} process.stdout.write(String(j[process.argv[1]] ?? ""))' "$1"; }
notarize() {
  # notarize <file> <what>
  local res id status
  say "  $2: sent to Apple's notary service, waiting for its answer (usually a few minutes)…"
  res="$(xcrun notarytool submit "$1" "${NOTARY[@]}" --wait --timeout 2h --output-format json 2>>"$LOG")" || true
  printf 'notarytool (%s): %s\n' "$2" "$res" >>"$LOG"
  id="$(printf '%s' "$res" | field id)"
  status="$(printf '%s' "$res" | field status)"
  if [ "$status" != Accepted ]; then
    if [ -n "$id" ]; then
      xcrun notarytool log "$id" "${NOTARY[@]}" "$OUT/$BASE.notary-$2.json" >>"$LOG" 2>&1 || true
      fail "Apple did not accept the $2 (${status:-no status}, submission $id). What it found: $OUT/$BASE.notary-$2.json"
    fi
    fail "the notary service gave no answer for the $2: $(tail -3 "$LOG" | tr '\n' ' ')"
  fi
  say "  $2: accepted ($id)"
}
staple() {
  xcrun stapler staple "$1" >>"$LOG" 2>&1 || fail "could not staple the ticket to ${1##*/} (log: $LOG)"
  xcrun stapler validate "$1" >>"$LOG" 2>&1 || fail "the ticket stapled to ${1##*/} does not validate (log: $LOG)"
}

notarize_app() {
  ditto -c -k --keepParent "$APP" "$W/Lanes.zip" >>"$LOG" 2>&1 || fail "could not zip the app for the notary service"
  notarize "$W/Lanes.zip" app
  staple "$APP"
}

# --- The disk image ----------------------------------------------------------
# The app beside a link to /Applications: open it, drag one onto the other.
make_image() {
  mkdir "$W/dmg"
  ditto "$APP" "$W/dmg/Lanes.app" >>"$LOG" 2>&1 || fail "could not copy the app onto the image"
  ln -s /Applications "$W/dmg/Applications"
  hdiutil create -quiet -volname Lanes -srcfolder "$W/dmg" -fs HFS+ -format UDZO -ov "$W/$BASE.dmg" >>"$LOG" 2>&1 ||
    fail "hdiutil could not make the image (log: $LOG)"
  # An image is not code: Gatekeeper judges the app on it. Signed with the
  # certificate it says who made it; ad hoc it would say nothing, so it is not.
  if [ "$ADHOC" = 0 ]; then
    codesign --force --timestamp --sign "$SHA1" "$W/$BASE.dmg" >>"$LOG" 2>&1 || fail "codesign refused the image (log: $LOG)"
    codesign --verify --strict "$W/$BASE.dmg" >>"$LOG" 2>&1 || fail "the signed image does not verify (log: $LOG)"
  fi
  if [ "$NOTARIZE" = 1 ]; then
    notarize "$W/$BASE.dmg" "disk image"
    staple "$W/$BASE.dmg"
  fi
}

# --- As Gatekeeper sees a download ------------------------------------------
# The image, and the app on it as it mounts — which is what a new Mac runs.
gate() {
  # gate <type> <path> [context]
  local said
  if [ -n "${3:-}" ]; then
    said="$(spctl --assess --type "$1" --context "$3" -vv "$2" 2>&1)" || fail "Gatekeeper refuses ${2##*/}: $(printf '%s' "$said" | tr '\n' ' ')"
  else
    said="$(spctl --assess --type "$1" -vv "$2" 2>&1)" || fail "Gatekeeper refuses ${2##*/}: $(printf '%s' "$said" | tr '\n' ' ')"
  fi
  printf 'spctl %s %s: %s\n' "$1" "${2##*/}" "$said" >>"$LOG"
  [[ "$said" == *"source=Notarized Developer ID"* ]] || fail "Gatekeeper accepts ${2##*/} but not as notarised: $(printf '%s' "$said" | tr '\n' ' ')"
}
check_image() {
  local IMAGE ON_IMAGE
  mkdir "$W/mnt"
  IMAGE="$W/$BASE.dmg"
  if [ "$ADHOC" = 1 ]; then
    # As a browser leaves it: a copy marked as downloaded. The image itself
    # stays unmarked.
    IMAGE="$W/downloaded.dmg"
    cp "$W/$BASE.dmg" "$IMAGE"
    xattr -w com.apple.quarantine "0083;$(printf '%x' "$(date +%s)");Safari;" "$IMAGE" >>"$LOG" 2>&1 ||
      fail "could not mark the copy as downloaded (log: $LOG)"
  fi
  hdiutil attach -quiet -nobrowse -noautoopen -readonly -mountpoint "$W/mnt" "$IMAGE" >>"$LOG" 2>&1 ||
    fail "could not mount the image to check it (log: $LOG)"
  MOUNTED="$W/mnt"
  [ -d "$W/mnt/Lanes.app" ] || fail "the image has no Lanes.app"
  [ -L "$W/mnt/Applications" ] || fail "the image has no Applications link"
  codesign --verify --deep --strict --verbose=2 "$W/mnt/Lanes.app" >>"$LOG" 2>&1 ||
    fail "the app on the image does not verify — macOS would call it damaged (log: $LOG)"
  if [ "$ADHOC" = 1 ]; then
    ON_IMAGE="$(codesign -dvv "$W/mnt/Lanes.app" 2>&1 || true)"
    [[ "$ON_IMAGE" == *"Signature=adhoc"* ]] || fail "the app on the image is not signed ad hoc (log: $LOG)"
    # Refused, as a download that is not notarised is: logged, not judged.
    { printf 'spctl execute (expected to refuse): '; spctl --assess --type execute -vv "$W/mnt/Lanes.app" 2>&1 || true; } >>"$LOG"
    if command -v syspolicy_check >/dev/null; then
      { echo 'syspolicy_check distribution:'; syspolicy_check distribution "$W/mnt/Lanes.app" 2>&1 || true; } >>"$LOG"
    fi
  fi
  if [ "$NOTARIZE" = 1 ]; then
    gate open "$W/$BASE.dmg" context:primary-signature
    gate execute "$W/mnt/Lanes.app"
    xcrun stapler validate "$W/mnt/Lanes.app" >>"$LOG" 2>&1 || fail "the app on the image carries no ticket (log: $LOG)"
  fi
  hdiutil detach -quiet "$W/mnt" >>"$LOG" 2>&1 || hdiutil detach -quiet -force "$W/mnt" >>"$LOG" 2>&1 || true
  MOUNTED=""
}

# --- Each image in turn ------------------------------------------------------
for a in $ARCHES; do
  BASE="$STEM-$(called "$a")"
  W="$WORK/$a"
  mkdir "$W"
  say "$BASE.dmg"
  echo "== $BASE" >>"$LOG"
  make_app "$a"
  for_arch "$a"
  sign_app
  if [ "$NOTARIZE" = 1 ]; then notarize_app; fi
  make_image
  check_image
  say "  checked as a download"
done

# Every one has passed: now they are kept.
say ""
DMGS=()
for a in $ARCHES; do
  BASE="$STEM-$(called "$a")"
  DMG="$OUT/$BASE.dmg"
  mv "$WORK/$a/$BASE.dmg" "$DMG"
  (cd "$OUT" && shasum -a 256 "$BASE.dmg" >"$BASE.dmg.sha256")
  SUM="$(cut -d' ' -f1 <"$DMG.sha256")"
  SIZE="$(du -h "$DMG" | cut -f1 | tr -d ' ')"
  echo "done: $DMG ($SIZE, sha256 $SUM)" >>"$LOG"
  say "Ready: $DMG"
  say "  $SIZE, sha256 $SUM"
  DMGS+=("$DMG")
done
if [ "$NOTARIZE" = 1 ]; then
  say "Signed, notarised and stapled; Gatekeeper accepts each image and the app on it."
elif [ "$ADHOC" = 1 ]; then
  say "Signed ad hoc, not notarised; as a download the signature verifies, so macOS asks once"
  say "(Privacy & Security → Open Anyway) and never calls it damaged."
fi

# --- What would publish it ---------------------------------------------------
if [ "$TEST" = 0 ]; then
  url="$(git -C "$ROOT" remote get-url origin 2>/dev/null || true)"
  SLUG="$(printf '%s\n' "$url" | sed -nE 's#^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)([^/]+/[^/]+)$#\2#p' | sed 's#\.git$##')"
  SLUG="${SLUG:-<owner>/lanes}"
  NOTES="$(git -C "$ROOT" rev-parse --absolute-git-dir)/lanes-release-notes-$VERSION.md"
  if [ ! -s "$NOTES" ]; then
    # The section headed `## <version>` or `## <version> …`, to the next `## `.
    NOTES="$OUT/$STEM.notes.md"
    git -C "$ROOT" show "$SHA:CHANGELOG.md" 2>/dev/null | awk -v v="$VERSION" '
      /^## / { if (on) exit; h = substr($0, 4); if (h == v || index(h, v " ") == 1) { on = 1; next } }
      on { print }
    ' | sed -e '/./,$!d' >"$NOTES" || true
  fi
  # Which one to download, in a line.
  case "$ARCHES" in
    "arm64 x64") WHICH="\`$STEM-arm64.dmg\` below for a Mac with Apple Silicon (M1 or later), or \`$STEM-intel.dmg\` for one with an Intel processor (the Apple menu → *About This Mac* says which)" ;;
    arm64) WHICH="\`$STEM-arm64.dmg\` below, for a Mac with Apple Silicon (M1 or later)" ;;
    *) WHICH="\`$STEM-intel.dmg\` below, for a Mac with an Intel processor" ;;
  esac
  if [ "$ADHOC" = 1 ]; then
    # What anybody landing on the release page needs first: how to open it.
    {
      cat <<NOTE
**To install:** download $WHICH. Open it, and drag **Lanes** onto **Applications**. It needs macOS 12 or later.

This build is not notarised by Apple yet, so the first time you open Lanes, macOS says it could not verify it and does not open it. Click **Done** (not *Move to Trash*). Then open **System Settings → Privacy & Security** (on macOS 12: System Preferences → Security & Privacy), scroll down to **Security**, and next to "Lanes was blocked…" click **Open Anyway**; confirm with **Open Anyway** and your password or Touch ID. The button is there for about an hour after you tried to open Lanes. From then on Lanes opens like any other app. Each new version asks this once.

---

NOTE
      cat "$NOTES"
    } >"$OUT/$STEM.install-notes.md"
    NOTES="$OUT/$STEM.install-notes.md"
  fi
  IMAGES="$(printf ' "%s"' "${DMGS[@]}")"
  say ""
  say "Nothing is pushed or published. To publish it, by hand:"
  say "  1. The tag on GitHub, if it is not there yet: git -C $ROOT push origin $REF"
  say "  2. The release, with the download: gh release create $REF$IMAGES -R $SLUG --verify-tag --title 'Lanes $VERSION' --notes-file \"$NOTES\""
  say "     (a release already made for $REF takes it with: gh release upload $REF$IMAGES -R $SLUG)"
fi
