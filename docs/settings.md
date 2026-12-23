# Settings

What can be set, and where: the small panel ⌘, opens; the full Settings
behind it — the folder Lanes works in and the lanes you file threads into,
models, safety, skills, prompts and the interface; and the theme, which is
flipped from the top bar rather than kept in the panel. Safety and prompts have
pages of their own: [Safety](safety.md), [Prompts](prompts.md). Back to the
[README](../README.md).

## The panel

⌘, opens a 290px panel, not a modal: three toggles, the highlight colour, how
links wear it, the language and the keyboard map, which is what most days need. In a window too
short for all of it, the panel scrolls.

- **Lane in the head** — show which lane or folder the open thing belongs to.
- **Keep the browser open** — otherwise the rail hides again once you pick.
- **Wide measure** — a longer line, for tables and dense notes.
- **Highlight** — the colour `==highlights==` are drawn in: yellow, green,
  blue, pink, purple or grey, each with its own value in the dark.
- **Links** — how a link in a note or a reply is drawn, in READ, WRITE and
  threads alike. COLOUR (the default) is the highlight's own hue, deep
  enough to be read as words (4.5:1 on the sheet, a card and its own marker),
  over a rule of the same hue; in the dark it is the amber the phone app
  draws its links in, whatever the highlight; MARKER is ink words on a low band of the
  highlight itself, under the lower half of the line so a link never reads as
  a highlighted word; INK is the achromatic look links had, ink over a grey
  rule. `data-links` on the root sets `--link`, `--linkLine` and `--linkMark`
  (styles/tokens.css); Ink sets none, and every link falls back to the look
  it always had. The words in the panel's note wear the pick.
- **Language** — SYSTEM, ENGLISH or DEUTSCH, the same three as Interface
  below; here because it is the one setting someone who cannot read the
  window's language has to find.

Under the *Models, safety, skills and prompts →* row (below) is **Check for
updates** (see Updates), and at the panel's foot, which Lanes this is:
`Lanes <version>`, the version a release carries, and `build <commit>`, the
commit the app was built from, with a `+` when its tree had changes. The full Settings says the same at the foot of its
rail. `checks/settings-version.js` holds both to the version Electron reads
from package.json.

Everything that changes what the app works on, or how the CLI actually runs,
is one row further in — the panel's *Models, safety, skills and prompts →* —
on six pages: **Notes & lanes**, **Models**, **Safety**, **Skills**,
**Prompts** and **Interface**. Those are settings you set once; the ones above
are the ones you reach for.

A switch is there to change real behaviour. A control that only looks like a
setting is worse than no control. A "confirm before writing files" switch was
considered and left out because it would promise a diff before every write,
and the CLI has no way to show one. One switch falls short of that today; see
Interface, below.

## Notes & lanes

**The folder.** Lanes works in one folder of markdown notes — the vault — and
every thread is a Claude Code session started in it, so the threads you see are
the sessions the CLI has kept for that folder
(`~/.claude/projects/<the folder's path, dashed>/`), including any you ran from
a terminal there. The folder is chosen at first launch, in the **setup**
window (see [README → First run](../README.md#first-run)): the language,
Claude Code and how much Claude may do, the folder, its starter folders or
its lanes, `about-me.md`, the skills to start with, the look and Lanes UI —
and nothing written until its last screen, which lists every file first.
Quit there, or closing it, writes nothing. *Try the sample instead*, on its
first screen, copies the sample into a folder you pick, as `Lanes Sample` —
`Lanes Sample 2` when that is taken, never over anything — and, into a state
file with no lanes and no read-only folders of its own, brings its own setup:
the lanes Garden and Kitchen, and `inbox/` read only. If the folder has gone,
a dialog asks for it at launch, naming it, with **Choose a folder…**, **Use
the sample** and **Quit**. The **Vault** row here shows the folder; *Change…*
picks another with the system's folder picker, and Lanes relaunches in it;
nothing in the old folder is touched. While a turn is running anywhere,
*Change…* asks first, since the relaunch stops it: *A turn is running.*, with
*Keep working* the default and *Switch and stop it* a click of its own.
*Set up…* beside it (and *Set Up This Folder…* in the Lanes menu) opens setup
again on this folder, without the folder screen: it adds only what is not
there, replaces only its own section of `CLAUDE.md`, and reloads the window
when finished, asking first while a turn runs. `checks/vault-chooser.mjs`,
`vault-change.js`, `setup.js`, `checks/setup-plan.mjs`.

**Lanes** are what you are working on, and they are yours: there are none
until you make one, or take the sample's two. A lane is a **name** and a
**folder** of the vault — `projects/garden`, `Clients/Acme`, `essays` — and
nothing else; no folder name means anything to the app on its own. With lanes:

- **A thread is filed in the lane whose folder holds the notes it worked on.**
  The touched-notes index (see [How it
  works](architecture.md#the-touched-notes-index)) knows which vault files each
  thread read, wrote, edited or named in a shell command, weighted so that
  writing a note counts for more than grepping past it; the lane those weights
  point at is the thread's. A path is in a lane when it sits under the lane's
  folder, at a folder boundary and case aside, and when lanes nest the **deepest
  folder wins**: `projects/garden/beds.md` is Garden's even with a lane on
  `projects` as well. A thread that worked on nothing inside any lane is in
  none, and the rail's Lanes mode shows it under UNATTACHED.
  `src/shared/lanes.ts` is the one rule, asked by main and by the window alike;
  `checks/lane-detect.mjs` holds it.
- **A skill belongs to the lane its folder's name starts with**, the lane's
  name lower-cased and hyphenated: `garden-check` is Garden's, and a run of it
  is filed there. A skill that names no lane serves all of them.
- **You can overrule it.** Right-click a thread and pick a lane under *Move to
  lane*. A thread started on a note is filed in the note's lane, and a prompt
  with a lane of its own files its runs there.

The lanes editor lists them as `name · folder`, in the rail's order. **Add
lane** takes a name and a folder picked from the vault's top-level folders and
the ones a level down; a name or a folder another lane has is refused. A lane
is renamed in place, and ↑ and ↓ reorder them, the rail following. A lane's id
— its name's slug and four random characters — is made once and never
changes, so a rename keeps every thread and override filed under it. × asks
first and says what it costs — *3 threads are filed in Garden; they become
unassigned.* — with Keep the default; the folder and its notes stay as they
are, and a thread moved into the lane by hand keeps its move on file, ignored
while the lane is gone. With no lanes, the editor offers one per top-level
folder — not a hidden one, not `_templates`, not one kept read only — and
*Use these* makes them all. Lanes are kept in the state file as
`lanes: [{ "id", "name", "folder" }]`. **Notes shown per lane**, there while
there are lanes, sets how many threads a lane's band in the rail shows before
its `N more` row: 8 to start, from 2 to 24, and the thread you are on is shown
whatever it says. With no lanes, the rail has no Lanes mode, the palette's
thread rows name no lane and the menus have no *Move to lane*.
`checks/lanes-crud.js`, `lanes-none.js`.

**Read-only folders**, one per line, none by default; a folder is matched the
way a lane's is, at a folder boundary and case aside. A note under one opens in
READ with no switch to WRITE, saying *read only — its folder is kept read only
(Settings → Notes & lanes)*, and main refuses to write it, rename it, move it
in or out, put it in the Trash or make a new note there; a rename elsewhere
leaves the links in it alone. It takes hold at once, with nothing to relaunch.
It binds Lanes, not Claude: a session's own edits are the CLI's, and what
Claude may change is the safety mode's question. `checks/read-only-rule.mjs`,
`settings-folders.js`.

**New notes go to** one folder, made if it is not there yet — the vault root
while the field is empty, as its placeholder says, and the root as well when
the folder named is kept read only. A name typed into ⌘K as `folder/name`
still overrides it. `checks/new-note-folder.js`.

**Wrap when stepping the vault**, on to start: ⌥↓ on the rail's last row goes
back to the first, and ⌥↑ on the first to the last. Off, the ends are ends.

**`_templates/`** at the vault's root is a convention rather than a setting:
the touched-notes index leaves it out of a thread's linked notes and out of
"related", since a skeleton two threads filled in is not shared work.

## Models

Two controls on one row. **The dot** picks whether the composer offers that
model at all — a picker with everything in it is a picker you read every time —
and **the row** picks which model a new thread starts on. The default cannot be
put away, since the composer has to be able to name what a thread is running,
and a thread already set to a model keeps it offered even when it is hidden, for
the same reason. The hidden set is stored as `modelsOff`, off-by-exception like
`skillsOff`, so a model added later is offered rather than silently kept out.

**Adding one takes an id and gives back a verdict.** The id is what goes to
`--model` — an alias like `opus`, or a full model id — and it is checked
against the CLI before it is added — the smallest possible question, from a
temporary folder, with the file, shell and web tools denied — so an id it
cannot serve is refused on the spot, in the
CLI's own words, rather than at the moment you press send. The label beside it
is optional and cosmetic, and never sent anywhere; the row's second column
shows the id, because that is the fact worth having. A window can be given
too, in thousands (`200k` when left empty): the size the context meter
measures a thread on that model against, until the CLI has said the real one
at the end of a turn. A model added here is offered in the composer's picker
like the built-in ones, not only as the default. `checks/models.js` holds it.

**Default effort** — LOW, MID, HIGH, XHIGH or MAX, MID to start — is the
effort a new thread starts on.

## Safety, Skills, Interface

**Safety** holds the mode — Guarded, Standard or Autonomous; Guarded on a new
install, and Autonomous asks before it is chosen — and four switches: *Allow
shell commands* (off denies the shell outright, leaving reads and edits), *Let
artifacts load from the web* (off on a new install: *An artifact's own page
may load fonts, scripts and data from the web. Lanes itself still sends
nothing.* — see [Artifacts](artifacts.md#the-switch)), *Redact secrets in
transcripts* (anything shaped like a key or a token in a tool call is masked
before it reaches the screen) and *Keep tool call history* (off hides the tool
rows in a thread; the CLI's own transcript keeps them); all but the artifacts'
are on to start. What each mode lets Claude do is on its own page,
[Safety](safety.md).

**Skills** lists the vault's own `.claude/skills/`, read from the files
themselves rather than kept as a copy — at launch, and again after an edit or a
delete here. Each can be switched off (it is then denied to every thread and
run, and is not a row in ⌘K), its name and description edited — the two
frontmatter fields the app owns, the instructions under them untouched — or
deleted, which asks first and moves its folder to the vault's `.trash/skills/`
rather than erasing it. With lanes, each row says whose it is: its lane, or
ALL.

**Interface** starts with **Language** — SYSTEM, ENGLISH or DEUTSCH. SYSTEM,
the default, follows the Mac: German when German comes before English in its
preferred languages, English otherwise. A pick redraws the window and the menu
bar at once, nothing relaunched, and is kept as `language` in the state file.
It changes what Lanes says — menus, settings, chips, dialogs, dates and
times — and nothing that is yours: notes, thread titles and what Claude writes
stay as they were written, and Claude answers in the language you write in.
What Lanes sends to Claude on your behalf stays English either way (prompts,
quote headers, the comment walk-through, a thread's naming), so a setting here
never changes how Claude reads a request. The items macOS adds to the menus
itself, such as *Start Dictation*, follow the Mac's language rather than this
one. `checks/language.js` holds the switch and `checks/i18n.mjs` holds every
word to its German.

Then **Quick menu**: how [the quick menu at the right edge](artifacts.md#the-quick-menu)
comes out — AT THE EDGE (the default: the pointer touching the window's right
edge), AFTER A PAUSE (resting there a moment) or ONLY BY KEY (⌥8, or the key
you gave it) — and *Shortcuts and keys…*, which opens the menu's own panel on
the shortcuts, their keys and how the column looks. Kept as `edgeMenu` in the
state file.

Then **Quick prompt**: the key of [the quick prompt](threads.md#a-thread-from-anywhere)
(⌃⇧Space to start, or *No key*) and *Change the key…*, which opens
*Shortcuts and keys* on it. The key always works with any app in front, so
it needs ⌘ or ⌃ — ⌥ and a key would take a character from every app. Kept as
`edgeMenu.promptKey`.

Then **Read aloud**: a voice for German and one for English, each
*Automatic* — the best voice of that language installed, named beside it —
or one of the Mac's voices of that language picked by name (never one that
speaks through a server), with *Try* to hear a line in it; and the speed,
0.8× to 2×, the same one the status bar's player steps through. Kept as
`speechVoices` (by each voice's `voiceURI`) and `speechRate`. A voice picked
and later removed from the Mac falls back to Automatic. When the best a
language has is one of the small voices a Mac comes with — Samantha or Anna in
their smallest form, which is what makes reading sound thin — a box under the
speed says so, names Premium voices worth downloading (Ava or Zoe for English,
Petra or Anna for German) with where they are — Read & Speak, ⓘ beside
System voice, the language, the voice — and *Open voice settings* opens
System Settings there; they are free; once Lanes is reopened, Automatic reads in
the new voice. With a better voice there, the note ends in *More voices in
System Settings* instead. See [Reading a note aloud](notes.md#reading-a-note-aloud).

Above them, **Voices**: THE MAC (the default) or ELEVENLABS, kept as
`speechEngine`. ElevenLabs asks for your API key — pasted once, *Keep*, and
from then on shown only as *kept in the Keychain · …ab12*, its last four
characters, with *Forget* beside it; the key is never in the state file (see
[PRIVACY.md](../PRIVACY.md)). Then a voice for English and one for German,
picked from your account's own list — your own voices first, then the ones
made in that language, then the rest, since any of them speaks both — each
with *Try*; before you pick, each language gets the first voice made in it.
Then the model: MULTILINGUAL V2, ElevenLabs' own default and steady over long
reading; V4, the most expressive and the slowest to start a line; FLASH V2.5,
the quickest, at half the characters. Kept as `elevenVoices` (each voice's id
and name) and `elevenModel`. The speed is the same one. Under them the note
says what is sent, and *Forget the lines heard* empties the cache of lines
already heard. A key ElevenLabs refuses, an account out of characters, a voice
that has gone: the row under the key says which, and under it what ElevenLabs
answered in its own words — the status and its message, such as
`HTTP 401 · missing_permissions: …` for a key without the voices permission —
to look up or pass on. The status bar's notice keeps the same words in its
tooltip.

Then the theme — LIGHT, DARK or AUTO, the same three the top
bar cycles — and the text size — Small, Default, Large, Larger, also `⌘+` /
`⌘−` / `⌘0` — which sizes message and note text and leaves the controls where
they are. Then **Home**: the artifact the top bar's house and ⌥4 bring back, by
its path, with *Clear*, and *not in the vault* when its page has gone; an
artifact is made home from its tab's menu ([Artifacts](artifacts.md#home)).
Then three switches: the context meter, *Lift the selected pane*,
and *Show keyboard hints*, which changes nothing today: the shortcut line along
the bottom it names is no longer drawn, and nothing reads the switch.

**Updates** have no setting. *Update ready* in the status bar appears only while `npm run follow` has a build ready of a commit other than
the app's own, and `npm run follow -- off` is how it is turned off (see the
[README](../README.md#updating)). The panel's **Check for updates** asks for
one: follow.sh fetches your branch's upstream — `origin/main`, for a clone of
GitHub — into its own clone, builds it when it is newer, and the panel says
what it found in follow.sh's words; the build then comes to the status bar
like any other. Not following, it says how to turn following on. It is the one thing
Lanes starts that reaches the network, and only when pressed
(`checks/follow-check.mjs`, `checks/update-check.js`).

## iPhone

**Let your iPhone in** starts the link to Lanes on your iPhone, a remote for
this Mac: the phone lists your threads, reads them, talks into them, starts
new ones, says yes or no to a Guarded question, reads, writes and starts
notes (with photos and recordings, kept in `attachments/` beside the note),
opens the vault's
artifacts (Home and the starred pages first), stars them (the same stars as
here) and leaves voice notes. A thread
shows the notes it worked on, and a note the threads that worked on it. Every
thread still runs here, with this Mac's CLI, vault and sign-ins. A page can
have a phone version beside it, `name.mobile.html`; how to write one is in
[docs/mobile-pages.md](mobile-pages.md).
Off on a new install; off, nothing listens.

On, the link listens on this Mac's Tailscale address, and the line under the
switch says where (*Listening on 100.x.y.z:7861 · Tailscale*), how many phones
are connected, or why it is not listening: Tailscale not running (it looks
again every ten seconds), another program on the port, or a Mac that cannot
keep a key encrypted. Below it, the QR code your iPhone scans to pair, the
same pairing link to copy (**Copy pairing link**), and **Pair another
iPhone**, which makes a new key: the phone that had the old one is cut off at
once. **Forget the iPhone and switch off** deletes the key.

**Your on-the-go rule.** A turn sent from the phone tells the thread you are
on the go and that its replies are read aloud, and asks for short, spoken
answers. Write how you want it to talk to you then, and that is said instead
of the default; leave it empty when your `CLAUDE.md` already has a rule for
it. A turn from the Mac is told nothing of it.

**Voice notes go into** names the vault folder a voice note from the phone is
written to, as a new note called *Voice note 2026-11-30 18.48*; empty is the
vault's top-level inbox folder, whatever its case, or a new `Inbox`. A note
started on the phone goes there too, unless the phone picks another folder;
it is named by its title, or by its first line when it has none. As the
phone's own Settings choose, it starts with a line under the title saying when
(and where) it was begun, and a header with `created`, `source: iPhone`, its
tags (`phone` by default), the place and the spot, so search and Claude can
tell a note from the phone. A note
changed on the phone is saved as you type, and only over the version the phone
read: if it changed here meanwhile, the phone asks whether to keep both, use
its words or use the Mac's. A photo or a recording added on the phone goes into
`attachments/` in the note's folder, embedded as `![[…]]`, and shows in the
note here as a picture or a player.

**Recordings from the iPhone.** Holding the phone's dock button records a long
voice note or a meeting in the room. The phone only records; the Mac writes it
up, with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and the
Whisper large-v3 turbo model, so nothing of it leaves the Mac. Set it up once
with `bash build/whisper.sh` (Homebrew, then about 1.6 GB of model into
`~/Library/Application Support/lanes/whisper`); until then a recording waits
here, and this section says why, with **Check again**. A meeting is filed as a
transcript, `20261222-153005-check-in-garden.md`, with a header saying its
title, when it began (`created_at`, UTC), `source: meeting`, its length, what
wrote it up, and its tags (`transcript`, and the lane picked on the phone);
then the words in paragraphs, each with its time, and the moments marked on
the phone. **Meetings go into** names its folder; empty is a `transcripts`
folder beside where voice notes go, when the vault has one, else the voice
notes folder. A voice note is filed where voice notes go, as
`voice-note-2026-12-22-15-30.md`. A read-only folder takes these too: they are
new files, never written over another. **Start a thread on each one once it
is filed** (on by default) starts a thread told to file it: leave **For a
meeting** and **For a voice note** empty and Lanes words it, naming the vault's
own skills when it has them (a `synthesis` or `meeting` skill, a `voice-note`
skill, then `weave`), or by what the vault's `CLAUDE.md` says; `{file}` in
your own words is where the transcript was filed. The sound stays on this Mac,
in Lanes' own folder, outside the vault and Dropbox, for 30 days after it is
filed, then it goes. One that could not be written up or filed keeps its
sound, and is tried again later. The newest few are listed with where each
stands.

**Threads started on the phone, offered here.** A thread the phone starts runs
here and lands in the rail with the rest. Until you open it here, Lanes keeps
it on a short list, and when you come back to the Mac — Lanes in front again
after another app had it, the screen unlocked, the Mac woken, or a key or the
pointer touched after three minutes of nothing — a small card rises at the
foot of the rail's column: *2 threads started on your iPhone*, each by its name
and how long ago (one the rail has not swept in yet by the first line you
said). **Open both here** (*Open it here*, *Open all 3 here*) opens each in a
tab of its own in the thread pane, the newest in front; a row opens that one;
**Not now** lets them go: they stay in the rail and are not offered again. A
thread opened here any other way — from the rail, from ⌘K — comes off the list
too, and the card goes once nothing is left on it. One started while you sit
at the Mac waits for your next return. Launching Lanes counts as a return. No
sound, no Dock bounce, no notification. The list holds the newest twelve, for
two weeks (`checks/from-phone.mjs`, `checks/from-phone.js`).

What the link can and cannot reach is in [PRIVACY.md](../PRIVACY.md#the-network).

## Theming

`:root` is the light palette and dark is the override, which inverts only the
ground: the desk stays the darkest surface, sheets sit above it, and `--ink`
flips so a filled ink shape is still the loudest thing on the pane.

**Appearance has three states**, cycled from the top bar: light, dark, and
`auto`, which a new install starts on. Auto is a real third state rather than
a checkbox — it defers to the system instead of storing a value, and it
subscribes to `prefers-color-scheme` so the system flipping at dusk actually
reaches the document. What is STORED is the preference; `data-theme` on the
root is only ever the resolved value, because a document cannot wear "auto".

A `prefers-color-scheme` block scoped to `:root:not([data-theme])` covers the
frames before the state file loads, so a dark-system user gets no white flash.

Appearance is deliberately **not** in the ⌘, panel. It is a view state you flip
while working, not a preference you go and configure, so it lives in the top
bar; Settings → Interface has the same three for anyone who looks there.

### The palette is achromatic, and where it is not

There are no accents and no lane hues. Identity is carried by uppercase mono
labels and by contrast — `active` is 600 ink, `blocked` sits mid, `done`
recedes; a failed tool row says so by weight. Two families only, both system
stacks, and no serif: a serif note body was tried in the design and rejected
because the type change read as a different app rather than a different
object.

There are exceptions to the ramp, and it is worth stating the rule that lets
each in rather than treating any as a lapse. **A find match is not part of the
document.** It is a transient answer to a question you just asked: it appears
as you type, it is gone on `esc`, and it belongs to nothing on the page.
Contrast alone cannot carry that. A grey wash sits on the same warm ramp as a
code block, a quote, a hover and a selected row, so on a dense transcript you
would be hunting a slightly different grey among six of them. A hue has no
rank in that ramp and cannot be mistaken for one, which is exactly what a mark
needs.

Amber rather than anything else, because it is the warm paper's own family: it
reads as a highlighter laid on the page rather than as an alert. It lives in
four tokens — `--find` / `--onFind` for every match, `--findNow` / `--onFindNow`
for the current one — with the wash going dark-amber in the dark theme so the
light body text still reads through it.

**The second is the session clock's ring**: orange from 70% of the window, red
from 90%, in `--warn` and `--alarm` — and the card's SESSION and WEEK figures
at the same thresholds. The same argument lets it in. It is not the document
either: it is a fact about the usage window, said in the top bar, and gone at
the next reset, and on the ramp it would be one more grey among the chips
beside it. Both are kept well clear of the amber, orange leaning towards red,
so a ring running low is never read as a search hit. They were chosen beside
the find marks in both themes rather than on their own, and in light they are
dark enough to read as text on a sheet.

**The third is a `==highlight==`, and it is yours.** It is a mark you put on
your own words, the way a highlighter is, in the colour you picked in the
panel. Its yellow is lemon rather than find's amber, so a find hit inside a
highlight still reads as one.

**The fourth is the graph's keystones**, in teal (`--graphKey`). A keystone
is a fact about the vault's shape that no grey can say — on the graph every
note is already a grey dot, picked notes and open ones are ink, and a ramp
step more would read as one more rank of the same thing, not as *the notes the
rest hang on*. It is the only hue the graph adds, it marks only keystones, and
*keystones* in the graph's SHOW takes it off. Teal because it is clear of every
other exception: not find's amber, the clock's orange and red, or any
highlight's wash; in light it is dark enough to read as text on a sheet, and
lighter in the dark theme for the same reason. See [the graph](graph.md#keystones-and-islands).

Nothing else gets one. A lane, a state, a role, a tool failure and every other
warning are facts *about* the document, and they stay on the ramp.
