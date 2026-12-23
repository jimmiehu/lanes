# Lanes

Lanes is a Mac app where your notes and your Claude Code threads sit side by
side. It runs over the Claude Code CLI you already have, and keeps no account,
key or login of its own. Your folder of markdown notes is the working
directory: the notes Claude reads and writes are the ones on the right of the
window, and every session run in that folder is a thread on the left.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/lanes-dark.png">
  <img alt="Lanes on its sample vault: a thread in the Garden lane, beside the note it edited" src="docs/img/lanes-light.png">
</picture>

## Requirements

- **macOS 12 Monterey or later**, on Apple Silicon or Intel.
- **Claude Code, installed and signed in.** Tested with **2.1.285**. Install it
  with `curl -fsSL https://claude.ai/install.sh | bash` (see
  <https://code.claude.com/docs/en/setup>), then run `claude` once in Terminal
  and sign in. Lanes finds `claude` through your login shell's `PATH` and the
  usual install directories; if yours lives elsewhere, set `LANES_CLAUDE` to
  its full path.
- **Node 22.12 or newer**, only to build it yourself and to run the checks.

## Download

From the [latest release](https://github.com/jimmiehu/lanes/releases/latest),
download the disk image for your Mac:

- `Lanes-<version>-arm64.dmg` for Apple Silicon (M1 or later);
- `Lanes-<version>-intel.dmg` for an Intel processor.

The Apple menu → *About This Mac* says which you have. Open the image and drag
**Lanes** onto **Applications**.

The app is not notarised by Apple yet, so macOS will not open it until you
say so, once:

1. Open Lanes from Applications. macOS says it could not verify that Lanes
   is free of malware, and does not open it. Click **Done**, not *Move to
   Trash*.
2. Open **System Settings → Privacy & Security** (on macOS 12, System
   Preferences → Security & Privacy), scroll down to **Security**, and next
   to "Lanes was blocked…" click **Open Anyway**. The button is there for
   about an hour after step 1.
3. Confirm with **Open Anyway** and your password or Touch ID.

From then on Lanes opens like any other app. Each new version asks this
once. If macOS ever says Lanes is *damaged*, the download is broken:
download it again, and please open an issue. If you would rather use
Terminal, `xattr -dr com.apple.quarantine /Applications/Lanes.app` does the
same as Open Anyway; only do it for a copy you downloaded from this
repository's releases.

The first launch opens setup (see [First run](#first-run)), which checks
Claude Code and offers to install it or sign you in when it is missing.

A downloaded Lanes does not update itself yet. When a new release comes out,
download its image and drag Lanes onto Applications again, replacing the old
one. Your notes, threads and settings are not inside the app, so they stay
as they were.

## Install from source

From a clone of this repository:

```sh
npm ci
npm run dev       # run it from source
npm run pack      # build dist/mac-arm64/Lanes.app
```

A development run shares its state with an installed Lanes, and only one Lanes
runs per state file: quit the app first, or give the run a state of its own
with `LANES_STATE=/some/dir npm run dev`.

`npm run pack` signs the app with your own code-signing certificate if you have
set one up (`LANES_SIGN_IDENTITY`, or its SHA-1 in `build/.sign-identity`; see
`build/sign.sh`), and ad hoc otherwise — enough for an app that stays on the
Mac that built it, not enough to hand to anyone else. It is not notarised.
What the releases carry is made by `build/release.sh`: the same build from a
tag, put on a disk image, and checked the way a downloaded copy is. With a
Developer ID certificate and an App Store Connect API key it signs and
notarises it, so macOS opens it without asking; without them, `--ad-hoc`
signs it ad hoc, and macOS asks once, as above. The script says how to get
both.
`npm run pack` will not write into `~/Library/CloudStorage`, where Dropbox and
other sync clients keep their folders, or into iCloud Drive's. Their file
provider stamps every file with extended attributes and puts them back faster
than they can be stripped, and `codesign` refuses a bundle that carries any.
If your clone lives in one, build somewhere local with
`LANES_BUILD_DIR="$HOME/Library/Caches/lanes-build" npm run pack`; the app is
then `$LANES_BUILD_DIR/mac-arm64/Lanes.app`.

`npm run install-app` builds the same way when the source has changed, and
copies the app into `/Applications`, over any `Lanes.app` already there,
quitting a running Lanes and reopening it; while a turn is running it leaves
the install for the next time it is run, and says so. The copy holds the lock
an update's install takes, so the two never write the app at once.
`build/refresh.sh` has the details, and how to run it as a Claude Code hook
instead.

Optional, and off until you turn it on: `npm run follow -- on <branch>` adds a
git hook that builds each new commit of that branch in a clone outside your
checkout, and Lanes then says **Update ready** in its status bar —
*Restart now*, or it goes in when you quit, if it is known to be newer than
the app. Quitting with one ready, a small panel says *Installing the update*
until Lanes closes, and the next launch says *Updated* in the status bar, or
why it did not go in. The clone is read from your own repository on disk, but its `npm ci`
downloads packages as any `npm ci` does. `npm run follow -- off` turns it off
and removes all it made; `build/follow.sh` has the rest.

## Updating

Each version is a [release on GitHub](https://github.com/jimmiehu/lanes/releases),
with what it brings from [CHANGELOG.md](CHANGELOG.md). To hear of the next one,
*Watch* the repository and choose *Custom → Releases*: Lanes never asks on its
own.

To take it, from your clone:

```sh
git pull
npm ci
npm run install-app
```

With `npm run follow -- on main` turned on, `git pull` is all of it: the pull
moves `main`, follow builds it in its own clone (running `npm ci` there when
`package-lock.json` changed), and Lanes says **Update ready**.

Or from inside Lanes: Settings (⌘,) → **Check for updates**. With follow on,
it fetches `origin/main` into follow's own clone — your checkout is left as it
is — and when there is something newer it builds it and says how many commits
it found; a minute or two later the status bar says **Update ready**, and
*Restart now* installs it. It is one of two things Lanes starts that reach the
network, and only when you press it; the other is reading aloud in
ElevenLabs' voices, off unless you switch it on.

## First run

Before it opens a window, Lanes opens **setup**: a window of eight short
screens that says "No account, no cloud, no tracking. Your notes stay in your
folder." and writes nothing until its last screen, where it lists exactly what
it will write. Quit, or closing the window, writes nothing and quits.

1. **Welcome.** The language (System, English or Deutsch). *Try the sample
   instead* skips the rest for the sample vault (below).
2. **Claude Code.** Lanes asks the CLI whether it is installed and signed in,
   and if not shows the one command to run, with Copy and *Check again*.
   Lanes keeps no account or key of its own. Here too: how much Claude may do
   without asking — Guarded (the default), Standard or Autonomous; see below.
3. **Folder.** Any folder of markdown notes, or a new one made in the picker.
   Every Claude Code session run in that folder shows up as a thread, terminal
   ones included, for as long as Claude Code keeps its transcript under
   `~/.claude/projects/`: Lanes reads those transcripts.
4. **Structure.** An empty folder is offered a few folders to start with —
   `inbox/`, `projects/`, `daily/`, `people/`, `_templates/` (in German
   `Eingang/`, `Projekte/`, `Tagesnotizen/`, `Personen/`) — each one renamed
   or left out, and up to three things you are working on, each a folder under
   `projects/` and a lane. A folder with notes keeps its layout: nothing is
   moved, and its top-level folders can be ticked to become lanes.
5. **About you.** Your name, what you do, what you will use Lanes for, how
   you like answers and in which language. It becomes `about-me.md`, which
   `CLAUDE.md` imports, so every thread starts knowing it.
6. **Skills.** Six to start with, ticked for what you said you do:
   `get-to-know-me` (an interview that adds to `about-me.md`), `daily-note`,
   `inbox-sort`, `weekly-review`, `meeting-notes` and `make-page`. Each is a
   `.claude/skills/<name>/SKILL.md` that names your folders, and each can be
   changed in Settings → Skills.
7. **Look.** Light, dark or auto, the highlight colour, the text size, and
   **Lanes UI**: one look for every HTML page Claude writes, copied into `ui/`
   from the app (nothing is downloaded).
8. **Ready.** The list: each file marked new, or *a section added* for a
   `CLAUDE.md` you already have. Setup never writes over a file. In
   `CLAUDE.md` it writes only between its own two marker lines, so running it
   again replaces its section and leaves your words alone.

Lanes then opens on *Start here* (a note on what is where), with
`/get-to-know-me` waiting, unsent, in a new thread.

**Use the sample** asks where to put it, and copies a small invented vault
that ships with the app (`fixtures/sample-vault` here) into a new folder
there called `Lanes Sample`: about thirty notes — a garden, a kitchen, some
reading, five daily notes — with Ada Lovelace and Grace Hopper as its
people. It brings two lanes, Garden and Kitchen, and keeps `inbox/` read
only, unless you already have lanes or read-only folders of your own. Its
*Start here* note is the guide.

If the folder Lanes had is gone, it does not set up again: it asks for the
folder by name — **Choose a folder…**, **Use the sample**, or **Quit**.

**Set up again** at any time: *Set Up This Folder…* in the Lanes menu, or
Settings (⌘,) → **Notes & lanes** → *Set up…*. The same screens, without the
folder one, on the folder Lanes has; nothing is moved or written over, and the
window reloads on what it wrote.

Lanes works on one folder at a time. To change it: Settings (⌘,) → **Notes &
lanes** → *Change…*; Lanes relaunches on the new folder, and asks first if a
turn is running, since the relaunch stops it.

**Lanes are yours, and there are none to begin with** (the sample brings
two). A lane is a name and a folder of your vault, added in the same section
from the vault's top-level folders and the ones a level down; with no lanes
yet, it offers one per top-level folder. A thread is filed in the lane whose
folder holds most of the notes it worked on, a write counting for more than a
read, and when lanes nest the deepest folder wins; a skill named `garden-…`
belongs to a lane called Garden. Nothing assumes a folder layout. Read-only
folders (none by default) and where new notes go (the vault root by default)
are set there too. One convention is built in: notes under `_templates/` are
scaffolding, so two threads that filled in the same template are not counted
as related.

**A new install starts Guarded.** The CLI refuses Claude's writes, commands and
outside calls, and Lanes asks you about each one above the composer. Approving
a file edit lets the rest of that turn edit files; approving a shell command,
or any other tool, runs the rest of that turn with `bypassPermissions` —
everything Claude does until the turn ends, not only the call you saw. The
next turn asks again. **Standard** lets reads and edits run and asks about
commands. **Autonomous** asks once, when you pick it: "Claude runs any command
and edits any file in this folder without asking." Scheduled prompts stay off
until you switch them on in Settings → Prompts; they run while Lanes is open,
even with its window closed, and quitting stops them. A scheduled run is
Autonomous only if you confirmed that prompt as Autonomous, and Standard at
most otherwise.

The keys to start with: **⌘K** finds any thread, note, task or comment, and
makes a new thread or note; **⌘N** makes a note; **⌘T** opens a tab in the pane
you are in; **⌘E** switches a note between reading and writing; **⌘F** finds
in the pane. The rest are in [docs/keys.md](docs/keys.md).

**Read aloud.** The play button in a note's bar, or on any message of a thread,
reads it in the Mac's own voices — a German note in a German voice — with the
status bar as its player; ⌥⌘R pauses and goes on
([docs/notes.md](docs/notes.md#reading-a-note-aloud)).

**On your iPhone.** Settings → iPhone lets Lanes on your iPhone in: a
remote for this Mac over Tailscale, which lists your threads, reads them,
talks into them by voice and reads the answers aloud, says yes to a question
and leaves voice notes in your inbox. Every thread still runs here. Pair by
scanning the code Settings shows ([docs/settings.md](docs/settings.md#iphone)).
The iPhone app itself is not public yet.

**English or German.** Lanes speaks German when the Mac lists German before
English, and English otherwise; **Language** in the panel ⌘, opens picks one for good, and
the window switches at once. Your notes and what Claude writes are not translated, and
Claude answers in the language you write in.

## Two ideas

**The panes have roles.** Threads always open on the left, notes always on the
right — and so do artifacts, the `.html` pages Claude writes in your vault,
drawn by their own page (the ones you come back to are kept in the Pages bar,
⌥6, [docs/artifacts.md](docs/artifacts.md#the-pages-bar)), and the graph of your notes and the links between
them (⌥5, [docs/graph.md](docs/graph.md)). Nothing has to be aimed, and the kinds can never swap
places under you: where something opens follows what it is, not which pane had
focus. A link to a note in one of Claude's replies opens the note on the right
and leaves the thread where it was. That is one rule — `paneFor` in
`src/renderer/src/state/pane.ts` — and every open goes through it.

**One document engine.** Threads and notes are drawn by the same markdown
parser and the same block components. A thread is a transcript and a note is
a page; the difference is structural, not decorative, so a table or a task in
Claude's answer looks exactly like the same thing in your note. A note has two
states. READ is the page, and nothing on it is a field. WRITE is one editor
with the markdown drawn live, each mark hidden until the caret reaches it — a
surface that takes iA Writer as its reference.

## What it is, what it isn't, what it depends on

- **Is:** a Mac app for working with Claude Code over a folder of markdown
  notes. Threads on the left, notes — and the pages Claude writes — on the
  right. Local, quiet, keyboard-first.
- **Isn't:** a Claude client with its own account or API key; a sync service;
  an Obsidian replacement or plugin host; cross-platform; a team tool.
- **Depends on:** Claude Code installed and signed in. What you send to Claude
  goes through that CLI to Anthropic, under your account and its terms. Lanes
  reads Claude Code's session files, an internal format that can change; this
  README says which version it was tested with.

Lanes itself makes no network calls, but for the ones you ask for: *Check for
updates* in Settings, a `git fetch` of your branch's upstream; and, if you
switch Settings → Interface → Read aloud to ElevenLabs and give it your API
key, each line being read, handed to `curl` for ElevenLabs to say in one of
its voices; and, if you switch on Settings → iPhone, a program of its own that
listens on this Mac's Tailscale address for your paired iPhone and nothing
else. An artifact — an
`.html` page in your vault, drawn on the right in a sandboxed frame — reaches
nothing either: its page is served from the vault by Lanes, and may load from the web only if you
switch on *Let artifacts load from the web* in Settings → Safety, when the
requests are the page's own, over `https:`, and Lanes still sends nothing of
its own ([docs/artifacts.md](docs/artifacts.md)). A picture a note embeds
from the web is not loaded either: it is a link that opens in your browser.
Two things reach further
than what you type, and [PRIVACY.md](PRIVACY.md) has both, with the rest of what Lanes sends
through the CLI: naming a thread the CLI has not named sends the first 600
characters of its opening message and of Claude's first reply to Haiku,
through the same CLI, with the file, shell and web tools denied and from
outside your vault; and the right-click menu on a path in backticks may look
the path up outside your vault, or ask Spotlight for it by name under your
home folder — on your click, metadata only. That menu's *Open* opens folders,
documents and media, and a script as text; anything else is only shown in the
Finder. Token-shaped strings in tool rows are masked on screen while a turn
streams in, and nowhere else. Links leave through one door — web and mail
links to your browser or mail app, a `file:` link to a vault note, a vault
artifact or the Finder, anything else refused.
The window cannot navigate away, the renderer is sandboxed, and every
`LANES_*` switch but `LANES_CLAUDE` works only in a development build. More in
[docs/safety.md](docs/safety.md).

State is `lanes-state.json` in `~/Library/Application Support/Lanes/`, beside
two caches Lanes rebuilds when they are gone (`lanes-index.json`,
`lanes-said.json`) and Electron's own files. To uninstall, delete the app and
that folder; your notes and your Claude Code sessions are untouched. If you
turned on `npm run follow`, run `npm run follow -- off` first, which removes
all that following made ([PRIVACY.md](PRIVACY.md) has the list).

## Status

**Early.** A download for Apple Silicon and one for Intel are on the releases
page (not notarised yet, so macOS asks once), or you build it yourself. Lanes asks no server for a newer
version on its own: a download is replaced by hand with the next one, and the
one update the app offers is a build made on your Mac, of your own checkout
or, when you press *Check for updates*, of what your branch's upstream has,
and only while `npm run follow` is on. Mac only, one vault at a time, the Claude
Code CLI and nothing else. What is missing or cut is in
[docs/known-gaps.md](docs/known-gaps.md).

## Docs

- [docs/notes.md](docs/notes.md) — READ and WRITE, the editor, comments
- [docs/artifacts.md](docs/artifacts.md) — the `.html` pages Claude writes, drawn on the right, and comments on them
- [docs/graph.md](docs/graph.md) — the vault as a graph of its notes and links, on the right: its keystones, its islands, and a panel to read it by
- [docs/threads.md](docs/threads.md) — threads, panes and tabs
- [docs/keys.md](docs/keys.md) — the keyboard, in full
- [docs/search.md](docs/search.md) — ⌘K, ⌘F, and what counts as a match
- [docs/prompts.md](docs/prompts.md) — prompts you keep, and their schedules
- [docs/settings.md](docs/settings.md) — every setting
- [docs/safety.md](docs/safety.md) — Guarded, Standard, Autonomous
- [docs/architecture.md](docs/architecture.md) — where things are, and how
- [docs/known-gaps.md](docs/known-gaps.md) — what is not there yet
- [PRIVACY.md](PRIVACY.md) — what Lanes reads, writes and sends
- [SECURITY.md](SECURITY.md) — how to report a vulnerability
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to propose a change
- [CHANGELOG.md](CHANGELOG.md)
- [LICENSE](LICENSE) — MIT

## Checks

Claims are checked, not asserted: the rule is that a sentence in these docs
that says what the app does has a script in `checks/` that holds the app to
it, proven red before green. `node checks/run.mjs --node` runs the checks on
pure modules. A driven check runs the real app in a world of its own — a
throwaway vault, usually a copy of the sample, and a fresh state under
`/private/tmp`, with a stand-in for the CLI, so nothing is sent or spent:
`--smoke` for the short list, `--all` for all of them, `--dev` to open the app
on such a copy and look, `--self-test` to prove the refusals. `--live` adds the
few that spend real turns. Driven checks take the front window while they run,
and hold with the screen locked; [checks/README.md](checks/README.md) has the
rest.
