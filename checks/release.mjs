// THE DOWNLOAD IS SIGNED WHOLE, NOTARISED, AND CHECKED AS A DOWNLOAD — OR NOT MADE.
//
// build/release.sh makes Lanes-<version>-arm64.dmg and Lanes-<version>-intel.dmg,
// the app anybody can download and open. Run here on a small repository and a small app bundle of
// the check's own, with stand-ins for every macOS tool it calls (codesign,
// security, xcrun's notarytool and stapler, hdiutil, spctl, ditto), it is held
// to what it says:
//
//   - before any build, it refuses: no Developer ID certificate (and says how
//     to make one), two of them unnamed, no key into the notary service or a
//     key with no Issuer ID, a release with no tag or a tag whose
//     package.json says another version, --no-notarize on a release, and an
//     output in a cloud-synced folder;
//   - it makes one image for each kind of processor, from one build, each with
//     code for that processor and no other, or neither image; --arch makes one;
//   - every piece of code is signed with the Developer ID, the hardened
//     runtime and a timestamp: each loose Mach-O file (thin, either way
//     round, or universal) before any bundle, bundles deepest first, the app
//     last; a bundle's own executable only with its bundle; frameworks
//     without entitlements, the helper apps and the app with them; nothing
//     that is not code;
//   - the app goes to the notary service and is stapled before it goes on the
//     image; the image is signed, notarised and stapled; Gatekeeper's answer
//     for the image and for the app on it as mounted must be "Notarized
//     Developer ID";
//   - a refusal from Apple leaves Apple's findings beside the log and no
//     image; Gatekeeper accepting it only as un-notarised fails it too;
//   - a --test build is named for its commit and says nothing of publishing;
//     --no-notarize asks nothing of Apple;
//   - --ad-hoc, with no certificate: no keychain, no key, nothing to Apple;
//     every piece signed ad hoc, inside out, without the hardened runtime;
//     the image unsigned; a copy marked as downloaded is mounted and the app
//     on it must verify strictly (or macOS would call it damaged), while
//     Gatekeeper's refusal is expected and only logged; the image kept is
//     not marked; the release notes start with the Open Anyway steps;
//   - it never publishes: `gh` is not run, and the command that would publish
//     is printed, with the release notes from CHANGELOG.md, or the ones
//     scripts/export.sh left in the checkout's .git.
//
// Nothing outside the check's own folder is touched.
//
//   node checks/release.mjs
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.argv[2] ?? join(here, '..'))
const script = join(root, 'build/release.sh')

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${String(detail).slice(0, 600)}` : ''}`)
  }
}
if (!existsSync(script)) {
  ok('there is a build/release.sh', false)
  console.log(`release: ${pass} passed, ${fail} failed`)
  process.exit(1)
}

const box = realpathSync(mkdtempSync(join(tmpdir(), 'lanes-release-')))
const exe = (p, body) => {
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, body)
  chmodSync(p, 0o755)
}
const calls = join(box, 'calls.jsonl')

/* ---------- the stand-ins ---------- */

const shims = join(box, 'shims')
// Every call, as one JSON line: the tool and its arguments.
const logCall = (tool) =>
  `node_real=${JSON.stringify(process.execPath)}; "$node_real" -e 'require("fs").appendFileSync(process.argv[1], JSON.stringify({tool: process.argv[2], args: process.argv.slice(3)}) + "\\n")' ${JSON.stringify(calls)} ${tool} "$@"\n`
exe(join(shims, 'uname'), `#!/bin/bash\nif [ "\${1:-}" = -s ]; then echo Darwin; else /usr/bin/env -i PATH=/usr/bin:/bin uname "$@"; fi\n`)
exe(
  join(shims, 'node'),
  `#!/bin/bash\nexec ${JSON.stringify(process.execPath)} "$@"\n`
)
exe(join(shims, 'security'), `#!/bin/bash\n${logCall('security')}printf '%s' "\${FAKE_IDENTITIES:-}"\n`)
exe(
  join(shims, 'codesign'),
  `#!/bin/bash
${logCall('codesign')}for last; do :; done
for a in "$@"; do
  case "$a" in
    -dvv | -dv)
      printf '%s\\n' "\${FAKE_DV:-Executable=x
Identifier=com.simonhoeher.lanes
CodeDirectory v=20500 size=1 flags=0x10000(runtime) hashes=1+1 location=embedded
Authority=Developer ID Application: Test Person (ABCDE12345)
Authority=Developer ID Certification Authority
Authority=Apple Root CA
Timestamp=17 Dec 2026 at 12:00:00
TeamIdentifier=ABCDE12345}" >&2
      exit 0 ;;
    --verify)
      # FAKE_VERIFY_FAIL=1 fails every verify; any other value only those whose path has it in.
      case "\${FAKE_VERIFY_FAIL:-}" in
        '') ;;
        1) echo "invalid signature" >&2; exit 1 ;;
        *) case "$last" in *"\$FAKE_VERIFY_FAIL"*) echo "invalid signature" >&2; exit 1 ;; esac ;;
      esac
      exit 0 ;;
  esac
done
[ -e "$last" ] || { echo "codesign: $last: No such file" >&2; exit 1; }
`
)
exe(join(shims, 'xattr'), `#!/bin/bash\n${logCall('xattr')}`)
exe(join(shims, 'syspolicy_check'), `#!/bin/bash\n${logCall('syspolicy_check')}echo "App has failed one or more pre-notarization checks"\nexit 1\n`)
exe(
  join(shims, 'ditto'),
  `#!/bin/bash
${logCall('ditto')}for last; do :; done
if [ "$1" = -c ]; then : >"$last"; exit 0; fi
cp -a "$1" "$2"
`
)
exe(
  join(shims, 'hdiutil'),
  `#!/bin/bash
${logCall('hdiutil')}cmd="$1"; shift
case "$cmd" in
  create)
    src=""; while [ $# -gt 1 ]; do [ "$1" = -srcfolder ] && src="$2"; shift; done
    out="$1"; rm -rf "$out.contents"; cp -a "$src" "$out.contents"; printf '%s' "$out.contents" >"$out" ;;
  attach)
    mnt=""; while [ $# -gt 1 ]; do [ "$1" = -mountpoint ] && mnt="$2"; shift; done
    cp -a "$(cat "$1")/." "$mnt/" ;;
  detach)
    for a in "$@"; do case "$a" in -*) ;; *) find "$a" -mindepth 1 -maxdepth 1 -exec rm -rf {} + ;; esac; done ;;
esac
`
)
exe(
  join(shims, 'spctl'),
  `#!/bin/bash
${logCall('spctl')}for last; do :; done
case "\${FAKE_SPCTL:-notarized}" in
  notarized) printf '%s: accepted\\nsource=Notarized Developer ID\\norigin=Developer ID Application: Test Person (ABCDE12345)\\n' "$last" >&2 ;;
  unnotarized) printf '%s: accepted\\nsource=Unnotarized Developer ID\\n' "$last" >&2 ;;
  rejected) printf '%s: rejected\\nsource=Unnotarized Developer ID\\n' "$last" >&2; exit 3 ;;
esac
`
)
// The real one where there is one (macOS, and most Linux with perl), else sha256sum, which writes the same line.
exe(join(shims, 'shasum'), `#!/bin/bash\nfor s in /usr/bin/shasum /bin/shasum; do [ -x "$s" ] && exec "$s" "$@"; done\n[ "$1" = -a ] && shift 2\nsha256sum "$@"\n`)
exe(
  join(shims, 'xcrun'),
  `#!/bin/bash
${logCall('xcrun')}for last; do :; done
case "$1" in
  --find) echo "/usr/bin/$2" ;;
  notarytool)
    case "$2" in
      submit) n=$(grep -c '"submit"' ${JSON.stringify(calls)}); printf '{"id":"sub-%s","status":"%s","message":"Processing complete"}\\n' "$n" "\${FAKE_NOTARY:-Accepted}" ;;
      log) echo '{"issues":[{"path":"Lanes.app/Contents/MacOS/Lanes","message":"The signature does not include a secure timestamp."}]}' >"$last" ;;
    esac ;;
  stapler) [ -e "$3" ] || exit 1 ;;
esac
`
)
for (const tool of ['gh', 'npm', 'npx']) exe(join(shims, tool), `#!/bin/bash\n${logCall(tool)}exit 1\n`)

/* ---------- a repository, and the app its build leaves ---------- */

const repo = join(box, 'repo')
const git = (...a) => spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8' })
mkdirSync(join(repo, 'build'), { recursive: true })
cpSync(script, join(repo, 'build/release.sh'))
cpSync(join(root, 'build/entitlements.mac.plist'), join(repo, 'build/entitlements.mac.plist'))
writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'lanes', version: '9.8.7' }, null, 2))
writeFileSync(join(repo, 'CHANGELOG.md'), '# Changelog\n\n## 9.8.7 — the test one\n\n- One thing it brings.\n\n## 9.8.6 — before\n\n- Older.\n')
spawnSync('git', ['init', '-q', '-b', 'main', repo])
git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'add', '-A')
git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'commit', '-q', '-m', 'Lanes 9.8.7')
git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'tag', '-a', 'v9.8.7', '-m', 'Lanes 9.8.7')
git('remote', 'add', 'origin', 'https://github.com/someone/lanes.git')
const short = git('rev-parse', '--short', 'HEAD').stdout.trim()

// The bundle electron-builder leaves, in small: Mach-O by its first bytes.
const MACHO = {
  arm64: Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0, 0, 1]),
  x64: Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0, 0, 1]),
  thin32: Buffer.from([0xce, 0xfa, 0xed, 0xfe, 0, 0, 0, 0]),
  fat: Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2])
}
const built = join(box, 'built')
const ran = join(box, 'build-ran')
exe(
  join(box, 'stand-in.sh'),
  `#!/bin/bash
set -e
echo "$3" >>${JSON.stringify(ran)}
[ -f "$1/package.json" ] || { echo "no source in $1" >&2; exit 1; }
case "$3" in arm64) d=mac-arm64 ;; x64) d=mac ;; *) echo "no such arch: $3" >&2; exit 1 ;; esac
mkdir -p "$2/$d"
cp -a ${JSON.stringify(built)}/"\${FAKE_BUILT:-$3}"/Lanes.app "$2/$d/"
`
)
// The same bundle twice, for each processor: 'thin64' is that one's code.
const file = (rel, body) => {
  for (const arch of ['arm64', 'x64']) {
    const at = join(built, arch, 'Lanes.app', rel)
    mkdirSync(dirname(at), { recursive: true })
    writeFileSync(at, body === 'thin64' ? MACHO[arch] : body)
  }
}
const FW = 'Contents/Frameworks'
file('Contents/Info.plist', '<plist/>')
file('Contents/MacOS/Lanes', 'thin64')
file('Contents/Resources/app.asar', 'not code')
file('Contents/Resources/swap.sh', '#!/bin/bash\n')
file('Contents/Resources/link/link.mjs', 'export {}\n')
file(`${FW}/Electron Framework.framework/Versions/A/Electron Framework`, 'thin64')
file(`${FW}/Electron Framework.framework/Versions/A/Libraries/libEGL.dylib`, 'thin64')
file(`${FW}/Electron Framework.framework/Versions/A/Libraries/libold.dylib`, MACHO.thin32)
file(`${FW}/Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler`, 'thin64')
file(`${FW}/Electron Framework.framework/Versions/A/Resources/icudtl.dat`, 'data')
for (const arch of ['arm64', 'x64']) {
  const app = join(built, arch, 'Lanes.app')
  symlinkSync('A', join(app, `${FW}/Electron Framework.framework/Versions/Current`))
  symlinkSync('Versions/Current/Electron Framework', join(app, `${FW}/Electron Framework.framework/Electron Framework`))
}
file(`${FW}/Squirrel.framework/Versions/A/Squirrel`, 'thin64')
file(`${FW}/Squirrel.framework/Versions/A/Resources/ShipIt`, MACHO.fat)
file(`${FW}/Electron Framework.framework/Versions/A/Helpers/deep/inner/tool`, 'thin64')
file(`${FW}/Lanes Helper.app/Contents/Frameworks/Inner.framework/Versions/A/Inner`, 'thin64')
for (const h of ['Lanes Helper', 'Lanes Helper (GPU)', 'Lanes Helper (Renderer)']) {
  file(`${FW}/${h}.app/Contents/Info.plist`, '<plist/>')
  file(`${FW}/${h}.app/Contents/MacOS/${h}`, 'thin64')
}

/* ---------- running it ---------- */

const ID = '1111111111111111111111111111111111111111'
const ONE = `  1) ${ID} "Developer ID Application: Test Person (ABCDE12345)"\n  2) 2222222222222222222222222222222222222222 "Apple Development: test@example.com (ZZZZZZZZZZ)"\n     2 valid identities found\n`
const home = join(box, 'home')
const keys = join(home, '.appstoreconnect')
mkdirSync(join(keys, 'private_keys'), { recursive: true })
writeFileSync(join(keys, 'private_keys/AuthKey_KEY123.p8'), 'not a real key')
writeFileSync(join(keys, 'issuer_id'), '00000000-0000-0000-0000-000000000000\n')
const out = join(box, 'out')

const run = (args = [], extra = {}) => {
  rmSync(calls, { force: true })
  rmSync(ran, { force: true })
  const env = {
    PATH: `${shims}:${process.env.PATH}`,
    HOME: home,
    TMPDIR: box,
    LANES_RELEASE_BUILD: join(box, 'stand-in.sh'),
    LANES_RELEASE_DIR: out,
    FAKE_IDENTITIES: ONE,
    ...extra
  }
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k]
  const r = spawnSync('bash', [join(repo, 'build/release.sh'), ...args], { cwd: repo, env, encoding: 'utf8', timeout: 120_000 })
  const log = existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  return { status: r.status, said: `${r.stdout}\n${r.stderr}`, calls: log, built: existsSync(ran) ? readFileSync(ran, 'utf8').trim().split('\n') : false }
}
const of = (r, tool) => r.calls.filter((c) => c.tool === tool)
const signed = (r) => of(r, 'codesign').filter((c) => c.args.includes('--sign')).map((c) => ({ path: c.args.at(-1), args: c.args }))
const rel = (p) => p.replace(/^.*\/dist\/mac(-arm64)?\/Lanes\.app/, 'Lanes.app')
const DMG = join(out, 'Lanes-9.8.7-arm64.dmg')
const INTEL = join(out, 'Lanes-9.8.7-intel.dmg')
const none = () => [DMG, INTEL].every((d) => !existsSync(d) && !existsSync(`${d}.sha256`))

/* ---------- refused before the build ---------- */

{
  const r = run([], { FAKE_IDENTITIES: '     0 valid identities found\n' })
  ok('no Developer ID: refused, nothing built', r.status === 1 && !r.built, r.said)
  ok('no Developer ID: says how to make one', /Manage Certificates/.test(r.said) && /Developer ID Application/.test(r.said), r.said)
  ok('an Apple Development certificate is not taken for one', !/signed as Apple Development/.test(r.said), r.said)
}
{
  const two = `${ONE}  3) 3333333333333333333333333333333333333333 "Developer ID Application: Test Person (ABCDE12345)"\n`
  const r = run([], { FAKE_IDENTITIES: two })
  ok('two Developer IDs, unnamed: refused, both listed', r.status === 1 && !r.built && r.said.includes(ID) && r.said.includes('3333333333'), r.said)
  const named = run(['--test', '--no-notarize'], { FAKE_IDENTITIES: two, LANES_RELEASE_IDENTITY: '3333333333333333333333333333333333333333' })
  ok('two Developer IDs, one named: signs with that one', named.status === 0 && signed(named).every((s) => s.args.includes('3333333333333333333333333333333333333333')), named.said)
  const wrong = run([], { LANES_RELEASE_IDENTITY: '2222222222222222222222222222222222222222' })
  ok('LANES_RELEASE_IDENTITY naming an Apple Development certificate: refused', wrong.status === 1 && !wrong.built, wrong.said)
}
{
  const r = run([], { HOME: join(box, 'nokeys') })
  ok('no notary key: refused before the build', r.status === 1 && !r.built && /notary/.test(r.said) && /issuer_id/.test(r.said), r.said)
  rmSync(join(keys, 'issuer_id'))
  const noIssuer = run([])
  ok('a key with no Issuer ID: refused', noIssuer.status === 1 && !noIssuer.built && /no Issuer ID/.test(noIssuer.said), noIssuer.said)
  writeFileSync(join(keys, 'issuer_id'), '00000000-0000-0000-0000-000000000000\n')
  const profile = run([], { HOME: join(box, 'nokeys'), LANES_NOTARY_PROFILE: 'lanes-notary' })
  const submit = of(profile, 'xcrun').find((c) => c.args[1] === 'submit')
  ok('a stored notarytool profile serves instead of the key', profile.status === 0 && submit?.args.includes('--keychain-profile') && submit.args.includes('lanes-notary'), profile.said)
}
{
  const r = run(['v1.0.0'])
  ok('a release with no such tag: refused, and says what makes one', r.status === 1 && !r.built && /export\.sh/.test(r.said), r.said)
  const notTag = run(['main'])
  ok('a release from a branch, not a tag: refused', notTag.status === 1 && !notTag.built, notTag.said)
  git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'tag', 'v0.0.1')
  const mismatch = run(['v0.0.1'])
  ok("a tag whose package.json says another version: refused", mismatch.status === 1 && !mismatch.built && /says 9\.8\.7/.test(mismatch.said), mismatch.said)
  git('tag', '-d', 'v0.0.1')
}
{
  const r = run(['--no-notarize'])
  ok('--no-notarize on a release: refused', r.status === 1 && !r.built, r.said)
  const synced = join(home, 'Library/CloudStorage/Dropbox/out')
  const s = run([], { LANES_RELEASE_DIR: synced })
  ok('an output in a cloud-synced folder: refused', s.status === 1 && !s.built && /cloud-synced/.test(s.said), s.said)
  const arch = run(['--arch', 'ppc'])
  ok('an --arch that is not one: refused', arch.status === 2 && !arch.built, arch.said)
}

/* ---------- the release ---------- */

{
  const r = run([])
  ok('the release: exits 0', r.status === 0, r.said)
  ok('the release: the image and its SHA-256 are in the output folder', existsSync(DMG) && existsSync(`${DMG}.sha256`), readdirSync(out).join(' '))
  ok('the release: the Intel one too, each made once', existsSync(INTEL) && existsSync(`${INTEL}.sha256`) && r.built.join(' ') === 'arm64 x64', `${r.built} ${readdirSync(out).join(' ')}`)
  const inside = (d) => (existsSync(d) ? readFileSync(d, 'utf8') : '')
  ok('the release: each image is made of the app for its processor', /\/arm64\//.test(inside(DMG)) && /\/x64\//.test(inside(INTEL)), `${inside(DMG)} ${inside(INTEL)}`)
  ok('the release: the log is beside it', existsSync(join(out, 'Lanes-9.8.7.log')))
  const sum = existsSync(`${DMG}.sha256`) ? readFileSync(`${DMG}.sha256`, 'utf8') : ''
  ok('the SHA-256 file names the image as it is called', /^[0-9a-f]{64}  Lanes-9\.8\.7-arm64\.dmg\n$/.test(sum), sum)

  const s = signed(r)
  const appSigns = s.filter((x) => x.path.includes('/dist/mac-arm64/Lanes.app'))
  const paths = appSigns.map((x) => rel(x.path))
  const code = [
    'Lanes.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libEGL.dylib',
    'Lanes.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libold.dylib',
    'Lanes.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler',
    'Lanes.app/Contents/Frameworks/Squirrel.framework/Versions/A/Resources/ShipIt'
  ]
  const intelPaths = s.filter((x) => x.path.includes('/dist/mac/Lanes.app')).map((x) => rel(x.path))
  ok('the Intel app is signed piece for piece like the other', intelPaths.length > 10 && intelPaths.join('\n') === paths.join('\n'), intelPaths.join('\n'))
  const bundles = [
    'Lanes.app/Contents/Frameworks/Electron Framework.framework',
    'Lanes.app/Contents/Frameworks/Squirrel.framework',
    'Lanes.app/Contents/Frameworks/Lanes Helper.app',
    'Lanes.app/Contents/Frameworks/Lanes Helper (GPU).app',
    'Lanes.app/Contents/Frameworks/Lanes Helper (Renderer).app'
  ]
  ok('every loose Mach-O file is signed, thin either way round or universal', code.every((c) => paths.includes(c)), paths.join('\n'))
  ok('every framework and helper app is signed', bundles.every((b) => paths.includes(b)), paths.join('\n'))
  ok('the app is signed, last', paths.at(-1) === 'Lanes.app', paths.at(-1))
  ok('each is signed once', new Set(paths).size === paths.length, paths.join('\n'))
  ok('nothing that is not code is signed on its own', !paths.some((p) => /app\.asar|swap\.sh|link\.mjs|icudtl\.dat|Info\.plist/.test(p)), paths.join('\n'))
  ok(
    "a bundle's own executable is signed only with its bundle",
    !paths.some((p) => /Contents\/MacOS\//.test(p) || /Versions\/A\/(Electron Framework|Squirrel)$/.test(p)),
    paths.join('\n')
  )
  const lastLoose = Math.max(...code.map((c) => paths.indexOf(c)))
  const firstBundle = Math.min(...bundles.map((b) => paths.indexOf(b)))
  ok('loose code before any bundle', lastLoose < firstBundle, paths.join('\n'))
  const deep = 'Lanes.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Helpers/deep/inner/tool'
  ok('loose code deepest first', paths.indexOf(deep) >= 0 && code.every((c) => paths.indexOf(deep) < paths.indexOf(c)), paths.join('\n'))
  const inner = 'Lanes.app/Contents/Frameworks/Lanes Helper.app/Contents/Frameworks/Inner.framework'
  ok('bundles deepest first: one inside a helper app before the helper', paths.indexOf(inner) >= 0 && paths.indexOf(inner) < paths.indexOf(bundles[2]), paths.join('\n'))
  ok(
    'every signature: the Developer ID, hardened runtime, secure timestamp',
    appSigns.length > 0 && appSigns.every((x) => x.args.includes(ID) && x.args.includes('--timestamp') && x.args.includes('runtime') && !x.args.includes('--deep')),
    JSON.stringify(appSigns.find((x) => !(x.args.includes(ID) && x.args.includes('--timestamp') && x.args.includes('runtime'))))
  )
  const ent = (p) => appSigns.find((x) => rel(x.path) === p)?.args.includes('--entitlements')
  ok('the app and its helper apps carry the entitlements', ent('Lanes.app') && ent('Lanes.app/Contents/Frameworks/Lanes Helper (GPU).app'), paths.join('\n'))
  ok('frameworks and loose code carry none', !ent('Lanes.app/Contents/Frameworks/Electron Framework.framework') && !ent(code[0]))
  const entFile = appSigns.find((x) => rel(x.path) === 'Lanes.app')?.args
  const entPath = entFile ? entFile[entFile.indexOf('--entitlements') + 1] : ''
  const entText = entPath && existsSync(entPath) ? readFileSync(entPath, 'utf8') : ''
  ok(
    'the entitlements: JIT, and nothing like camera, microphone or library validation off',
    /allow-jit/.test(entText) && !/device\.|disable-library-validation|allow-dyld/.test(entText),
    entText
  )

  const xc = of(r, 'xcrun')
  const submits = xc.filter((c) => c.args[0] === 'notarytool' && c.args[1] === 'submit')
  ok('two submissions an image: the app (zipped), then the image', submits.length === 4 && /Lanes\.zip$/.test(submits[2].args[2]) && /-intel\.dmg$/.test(submits[3].args[2]) && /Lanes\.zip$/.test(submits[0].args[2]) && /\.dmg$/.test(submits[1].args[2]), JSON.stringify(submits))
  ok('the key goes to notarytool by its path, id and issuer', submits[0]?.args.includes('--key') && submits[0].args.includes('KEY123') && submits[0].args.includes('--issuer'), JSON.stringify(submits[0]))
  const order = xc.map((c) => `${c.args[0]} ${c.args[1]} ${(c.args[2] ?? '').split('/').pop()}`)
  const iZip = order.findIndex((o) => o.startsWith('notarytool submit Lanes.zip'))
  const iStapleApp = order.findIndex((o) => o === 'stapler staple Lanes.app')
  const iDmg = r.calls.findIndex((c) => c.tool === 'hdiutil' && c.args[0] === 'create')
  const iStapleAppAll = r.calls.findIndex((c) => c.tool === 'xcrun' && c.args[1] === 'staple' && /Lanes\.app$/.test(c.args[2]))
  ok('the app is notarised and stapled before it goes on the image', iZip >= 0 && iStapleApp > iZip && iStapleAppAll < iDmg, order.join(' | '))
  ok('each image is stapled', ['arm64', 'intel'].every((a) => order.includes(`stapler staple Lanes-9.8.7-${a}.dmg`)), order.join(' | '))
  const dmgSign = of(r, 'codesign').find((c) => c.args.includes('--sign') && /\.dmg$/.test(c.args.at(-1)))
  ok('the image is signed with the Developer ID and a timestamp', dmgSign?.args.includes(ID) && dmgSign.args.includes('--timestamp'), JSON.stringify(dmgSign))
  const iDmgSign = r.calls.indexOf(dmgSign)
  const iDmgSubmit = r.calls.findIndex((c) => c.tool === 'xcrun' && c.args[1] === 'submit' && /\.dmg$/.test(c.args[2]))
  ok('the image is signed before it is notarised', iDmgSign >= 0 && iDmgSign < iDmgSubmit)
  const create = of(r, 'hdiutil').find((c) => c.args[0] === 'create')
  const attach = of(r, 'hdiutil').find((c) => c.args[0] === 'attach')
  ok('the image is made of the app and an Applications link, named Lanes', create?.args.includes('-volname') && create.args[create.args.indexOf('-volname') + 1] === 'Lanes', JSON.stringify(create))
  ok('the image is mounted without a window to check it', attach?.args.includes('-nobrowse') && attach.args.includes('-readonly'), JSON.stringify(attach))
  const gk = of(r, 'spctl')
  ok(
    'Gatekeeper is asked about the image and the app on it as mounted',
    ['arm64', 'x64'].every(
      (a) =>
        gk.some((c) => c.args.includes('open') && c.args.includes('context:primary-signature') && c.args.at(-1).includes(`/${a}/`) && /\.dmg$/.test(c.args.at(-1))) &&
        gk.some((c) => c.args.includes('execute') && c.args.at(-1).endsWith(`/${a}/mnt/Lanes.app`))
    ),
    JSON.stringify(gk)
  )
  ok('it never publishes: gh is not run', of(r, 'gh').length === 0)
  ok('it prints the command that would publish, with both images and the tag', r.said.includes(`gh release create v9.8.7 "${DMG}" "${INTEL}" -R someone/lanes --verify-tag`), r.said)
  const notes = join(out, 'Lanes-9.8.7.notes.md')
  const notesText = existsSync(notes) ? readFileSync(notes, 'utf8') : ''
  ok("the release notes are CHANGELOG.md's section for the version", /One thing it brings/.test(notesText) && !/Older|the test one/.test(notesText), notesText || 'no notes file')
  ok('no window: nothing is opened', !r.calls.some((c) => c.tool === 'open'))
}
{
  // The notes scripts/export.sh left in the checkout's .git, when there.
  const left = join(repo, '.git/lanes-release-notes-9.8.7.md')
  writeFileSync(left, 'Notes from the export.\n')
  const r = run([])
  ok("export.sh's release notes are used when it left them", r.status === 0 && r.said.includes(`--notes-file "${left}"`), r.said)
  rmSync(left)
}

/* ---------- refusals after the build ---------- */

{
  // Without the stand-in: npm here is a shim that fails.
  const r = run([], { LANES_RELEASE_BUILD: undefined })
  ok('`npm ci` failing stops it there: nothing after it is run', r.status === 1 && /the build failed/.test(r.said) && of(r, 'npm').length === 1 && of(r, 'npx').length === 0, JSON.stringify(of(r, 'npm')))
}
{
  const r = run([], { FAKE_NOTARY: 'Invalid' })
  ok("Apple's refusal: fails", r.status === 1, r.said)
  ok("Apple's refusal: its findings are beside the log", existsSync(join(out, 'Lanes-9.8.7-arm64.notary-app.json')), readdirSync(out).join(' '))
  ok("Apple's refusal: no image is left as if ready", none(), readdirSync(out).join(' '))
  ok("Apple's refusal: says where to read why", /notary-app\.json/.test(r.said), r.said)
}
{
  const r = run([], { FAKE_SPCTL: 'unnotarized' })
  ok('Gatekeeper accepting it only as un-notarised: fails, no image', r.status === 1 && none(), r.said)
  const rej = run([], { FAKE_SPCTL: 'rejected' })
  ok('Gatekeeper refusing it: fails, no image', rej.status === 1 && none(), rej.said)
}
{
  const r = run([], { FAKE_DV: 'Authority=Apple Development: test@example.com (ZZZZZZZZZZ)\nflags=0x10000(runtime)\nTimestamp=x' })
  ok('an app that does not read back as Developer ID-signed: fails', r.status === 1 && /not signed with a Developer ID/.test(r.said), r.said)
  const noRuntime = run([], { FAKE_DV: 'Authority=Developer ID Application: Test Person (ABCDE12345)\nflags=0x0(none)\nTimestamp=x' })
  ok('a signature without the hardened runtime: fails', noRuntime.status === 1 && /hardened runtime/.test(noRuntime.said), noRuntime.said)
  const v = run([], { FAKE_VERIFY_FAIL: '1' })
  ok('a signature that does not verify: fails, nothing sent to Apple', v.status === 1 && !of(v, 'xcrun').some((c) => c.args[1] === 'submit'), v.said)
}

/* ---------- one processor, and the wrong one ---------- */

{
  const r = run(['--arch', 'intel'])
  ok('--arch intel: that image, made alone', r.status === 0 && r.built.join() === 'x64' && existsSync(INTEL), r.said)
  ok('--arch intel: the publish command carries that image alone', r.said.includes(`gh release create v9.8.7 "${INTEL}" -R`), r.said)
  const a = run(['--test', '--no-notarize', '--arch', 'arm64'])
  ok('--arch arm64: that image, made alone', a.status === 0 && a.built.join() === 'arm64', a.said)
  // The Electron of the Mac it is built on, in both: the Intel one must not pass.
  const w = run([], { FAKE_BUILT: 'arm64' })
  ok("an app with another processor's code: fails, and neither image is kept", w.status === 1 && /not code for intel/.test(w.said) && none(), w.said)
  const v = run([], { FAKE_VERIFY_FAIL: '/x64/mnt/' })
  ok('one image that fails its check: neither is kept', v.status === 1 && none(), v.said)
}

/* ---------- ad hoc, with no certificate ---------- */

const ADHOC_DV = 'Executable=x\nIdentifier=com.simonhoeher.lanes\nCodeDirectory v=20400 size=1 flags=0x2(adhoc) hashes=1+1 location=embedded\nSignature=adhoc\nTeamIdentifier=not set'
{
  const r = run(['--ad-hoc'], { FAKE_IDENTITIES: '     0 valid identities found\n', HOME: join(box, 'nokeys'), FAKE_DV: ADHOC_DV, FAKE_SPCTL: 'rejected' })
  ok('--ad-hoc: no certificate and no key needed', r.status === 0 && [DMG, INTEL].every((d) => existsSync(d) && existsSync(`${d}.sha256`)), r.said)
  const s = signed(r).filter((x) => x.path.includes('/dist/mac'))
  const paths = s.map((x) => rel(x.path))
  ok(
    '--ad-hoc: every piece signed ad hoc, without the hardened runtime, entitlements or a timestamp',
    s.length > 20 && s.every((x) => x.args[x.args.indexOf('--sign') + 1] === '-' && !x.args.includes('runtime') && !x.args.includes('--entitlements') && x.args.includes('--timestamp=none')),
    JSON.stringify(s.find((x) => x.args.includes('runtime') || x.args[x.args.indexOf('--sign') + 1] !== '-'))
  )
  ok('--ad-hoc: still inside out, the app last', paths.at(-1) === 'Lanes.app' && paths.indexOf('Lanes.app/Contents/Frameworks/Squirrel.framework/Versions/A/Resources/ShipIt') < paths.indexOf('Lanes.app/Contents/Frameworks/Squirrel.framework'), paths.join('\n'))
  ok('--ad-hoc: nothing is asked of Apple, nothing looked up in the keychain', of(r, 'xcrun').length === 0 && of(r, 'security').length === 0, JSON.stringify(of(r, 'xcrun')))
  ok('--ad-hoc: the image is not signed', !of(r, 'codesign').some((c) => c.args.includes('--sign') && /\.dmg$/.test(c.args.at(-1))))
  const marks = of(r, 'xattr').filter((c) => c.args[0] === '-w')
  const attach = of(r, 'hdiutil').filter((c) => c.args[0] === 'attach')
  ok(
    '--ad-hoc: a copy of each marked as downloaded is what is mounted',
    marks.length === 2 && attach.length === 2 && marks.every((m, i) => m.args[1] === 'com.apple.quarantine' && attach[i].args.at(-1) === m.args.at(-1) && !/-(arm64|intel)\.dmg$/.test(m.args.at(-1))),
    JSON.stringify({ marks, attach })
  )
  ok('--ad-hoc: the image kept is not marked as downloaded', !marks.some((c) => c.args.at(-1).startsWith(out)))
  const verifyMounted = of(r, 'codesign').filter((c) => c.args.includes('--verify') && /\/mnt\/Lanes\.app$/.test(c.args.at(-1)))
  ok('--ad-hoc: the app on that copy must verify strictly, deep', verifyMounted.length === 2 && verifyMounted.every((c) => c.args.includes('--strict') && c.args.includes('--deep')), JSON.stringify(verifyMounted))
  ok("--ad-hoc: Gatekeeper's refusal of it is expected, and only logged", r.status === 0 && of(r, 'spctl').length > 0)
  ok('--ad-hoc: syspolicy_check is asked, where there is one, and only logged', of(r, 'syspolicy_check').length === 2)
  const notes = join(out, 'Lanes-9.8.7.install-notes.md')
  const text = existsSync(notes) ? readFileSync(notes, 'utf8') : ''
  ok(
    '--ad-hoc: the release notes start with how to open it, then the changelog',
    /^\*\*To install:\*\*/.test(text) && /Open Anyway/.test(text) && /Privacy & Security/.test(text) && /\*\*Done\*\*/.test(text) && text.indexOf('Open Anyway') < text.indexOf('One thing it brings'),
    text || 'no notes'
  )
  ok('--ad-hoc: the notes say which image is for which Mac', text.includes('`Lanes-9.8.7-arm64.dmg`') && text.includes('`Lanes-9.8.7-intel.dmg`') && /Intel processor/.test(text), text)
  ok('--ad-hoc: the publish command carries those notes', r.said.includes(`--notes-file "${notes}"`), r.said)
  ok('--ad-hoc: says macOS asks once and never calls it damaged', /Open Anyway/.test(r.said) && /never calls it damaged/.test(r.said), r.said)
}
{
  const r = run(['--ad-hoc'], { FAKE_DV: ADHOC_DV, FAKE_SPCTL: 'rejected', FAKE_VERIFY_FAIL: '/mnt/' })
  ok('--ad-hoc: an app on the image that does not verify fails, as "damaged"', r.status === 1 && /damaged/.test(r.said) && none(), r.said)
  const notAdhoc = run(['--ad-hoc'], { FAKE_SPCTL: 'rejected' })
  ok('--ad-hoc: an app that does not read back as ad hoc fails', notAdhoc.status === 1 && /not signed ad hoc/.test(notAdhoc.said), notAdhoc.said)
  const both = run(['--ad-hoc', '--no-notarize', '--test'])
  ok('--ad-hoc with --no-notarize: refused, nothing built', both.status === 1 && !both.built, both.said)
  const t = run(['--ad-hoc', '--test'], { FAKE_DV: ADHOC_DV, FAKE_SPCTL: 'rejected' })
  ok('--ad-hoc --test: named for its commit, says nothing of publishing', t.status === 0 && ['arm64', 'intel'].every((a) => existsSync(join(out, `Lanes-9.8.7-test-${short}-${a}.dmg`))) && !/gh release/.test(t.said), t.said)
}

/* ---------- a test build ---------- */

{
  const r = run(['--test'])
  const name = join(out, `Lanes-9.8.7-test-${short}-arm64.dmg`)
  ok('--test: named for its commit', r.status === 0 && existsSync(name), `${r.said}\n${readdirSync(out).join(' ')}`)
  ok('--test: notarised all the same', of(r, 'xcrun').filter((c) => c.args[1] === 'submit').length === 4)
  ok('--test: says nothing of publishing', !/gh release/.test(r.said), r.said)
  const n = run(['--test', '--no-notarize'])
  ok('--test --no-notarize: signed, nothing asked of Apple', n.status === 0 && signed(n).length > 0 && !of(n, 'xcrun').some((c) => c.args[0] === 'notarytool'), n.said)
  ok('--test --no-notarize: says macOS will warn about it', /will warn/.test(n.said), n.said)
}

rmSync(box, { recursive: true, force: true })
console.log(`release: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
