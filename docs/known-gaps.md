# Known gaps

What v0.3.0 does not do yet, and what is known to be thinner than the rest.
Said here so nobody has to find it out. Back to the [README](../README.md).

## Not built yet

- **The download is not notarised yet.** It is signed ad hoc
  (`build/release.sh --ad-hoc`), so macOS opens it only after *Open Anyway*
  in Privacy & Security, once per version, and every version is a stranger
  to macOS's privacy answers and to the keychain: expect to allow Lanes'
  key ("lanes Safe Storage") again after an update. A Developer ID
  certificate makes the same script sign and notarise it.
- **The download does not update itself.** The disk image on the releases
  page is a whole app, but Lanes does not look for a newer release:
  you take one by downloading its image and replacing the app. Settings →
  *Check for updates* still speaks of a clone of the repository, since it is
  for a Lanes built from source with `npm run follow`.
- **Your own build is for your own Mac.** `npm run pack` signs with your
  local certificate if you have one set up (`build/sign.sh`), ad hoc if not,
  and does not notarise, so a build copied to another Mac is one macOS will
  warn about. The download is made by `build/release.sh` instead.
- **Electron's fuses are at their defaults**, on the download too.
  `NODE_OPTIONS`, `--inspect` and the rest are left on, and the asar is not
  integrity-checked. Run-as-node has to stay on: the phone link runs on
  Electron's own Node.
- **No update check, and no help inside the app.** Lanes asks no server for a
  newer version and downloads nothing. The one update it offers is a build of
  your own checkout, made by `npm run follow` once you turn it on (see the
  README), whose `npm ci` downloads packages as any `npm ci` does. What would
  be its help is `docs/`.
- **Mac only, one vault at a time, Claude Code only.** Switching the vault
  relaunches the app.

## Thinner than the rest

- **Redaction is display masking, and only while a turn streams in.** A thread
  read back from its transcript shows its tool rows as the transcript has
  them. Nothing is redacted on disk; the CLI's transcripts are the CLI's.
- **A Guarded approval is coarser than one call.** Approving a refused shell
  command runs that one turn with the CLI's `bypassPermissions`; the next turn
  asks again. The row says so. The CLI has no per-call grant in headless mode.
- **Clipboard writes are allowed** to the app's own page. Every other
  permission a page can ask for is denied; `clipboard-sanitized-write` is
  granted, for the copy buttons — and to nothing framed in the page.
- **A note created with a leading slash** (`/notes/x`) is made under the vault,
  not refused: `''`, `.` and `/` all mean the vault root to the create
  handlers. It cannot leave the vault.
- **A skill's name is written into its `SKILL.md` frontmatter as typed.** A
  name with a line break in it would add a line to the frontmatter.
- **Pathway records in a state patch are not id-checked.** Thread ids handed
  to the thread, fork and trash channels are; the keys of a `pathways` map
  sent whole in a patch are not.
- **A generic top-level folder name can match outside the vault in a shell
  command.** The folders a Bash command's paths are read against are the
  vault's own top-level folders; a folder called `notes` also matches a
  `/notes/…` elsewhere in the same command. Tightening it would lose real
  touches written as `~/…` or `$VAR/…`.
- **The packaged app's View menu has Toggle Developer Tools.** It is
  Electron's standard View menu; the tools reach only what the window
  already can, and only for whoever is at the keyboard.
- **`npm run install-app` usually waits while Lanes is open.** It will not
  quit Lanes under a running turn, and it takes a live `claude` process as
  one — but a thread keeps its CLI between turns, so an open thread reads as
  a turn running and the install waits for Lanes to be quit. `npm run follow`
  offers its update inside the app instead, and waits for the reply itself.
- **One Lanes per state file is not proved by a check.** The lock is there
  (`requestSingleInstanceLock`); proving the second instance quits would mean
  launching two apps outside the runner.
- **The app window's own sandbox has no check of its own.** Its renderer runs
  `sandbox: true` with no node in the page; every driven check runs inside it,
  which proves it does not get in the way, not that it holds. An artifact's
  frame and the permission handler do have one (`artifact-sandbox.js`).
- **An update's signature is compared by name.** `build/swap.sh` takes a
  bundle whose `CFBundleIdentifier` and whose `Authority`, `TeamIdentifier`
  and `Signature` lines from `codesign -dvv` match the installed app's. That
  is not a designated requirement: a certificate with the same names would
  pass, and any two ad-hoc builds with Lanes' identifier match each other.
  Only `npm run follow` writes the `ready.json` that names the bundle, and
  whoever could write it instead can already run code as you.
- **`npm run follow -- install` cuts a running reply short.** With Lanes
  open it asks it to quit, as ⌘Q does, and quitting stops the CLI. *Restart
  now* in the app waits for a reply to land; `build/follow.sh` cannot tell
  whether one is running, since the CLI is kept between turns, and says so
  before it quits Lanes.

## Artifacts

- **Claude is asked, not stopped.** What every thread is told about pages
  ([Artifacts](artifacts.md#how-claude-makes-one)) is words in its system
  prompt, not a tool denied: a session that holds claude.ai's artifact tool
  can still publish there, and its link opens in your browser, not on the
  right. Asking the thread to save that page into the vault brings it in.
  `checks/session-prompt.mjs` holds what is said, not what Claude does with
  it; no check spends a real turn on it.
- **⌘F does not search inside an artifact.** Its page is in a frame of
  another origin, which the window's find cannot read.
- **An artifact's page can hand a web address to your browser without a
  click.** It may open links (`allow-popups`), and what it asks to open goes
  through the same door a link does: the web to your browser, mail to your
  mail app, anything else refused. Nothing is fetched by Lanes; but a page
  can ask for a browser tab unprompted. No check follows one there, since it
  would open your browser.
- **An artifact's page can copy to your clipboard when you press something on
  it.** The clipboard's permission is refused to it, so `navigator.clipboard`
  fails; but `document.execCommand('copy')`, which asks no permission, still
  puts the page's text on the clipboard in the moment after a press on the
  page, as in any browser. It does nothing without a press, and the page
  cannot read the clipboard either way. Seen in a one-off test against the
  same frame, policy and permission rules; no check reads your clipboard.
- **A page's draft is a mouse press's.** `window.lanes.draft` is taken only
  just after a press on the page, and a key does not count — so a page used
  from the keyboard alone cannot hand words over. A key could be a person's
  typing caught by a page that took the focus.
- **A page learns only that its draft was handed over,** not that a chip took
  it: the window may still pass it by — within a second of the last, or with
  the focus gone elsewhere — and the page cannot tell.
- **A page loaded late is followed late.** Main counts a file as an
  artifact's when it served it after that page and before the next one, and
  only one artifact is on screen at a time; a file a page loads after another
  artifact has been opened is not watched for that page until its page, or a
  file loaded earlier, changes.
- **A link inside an artifact to another page** opens that page in the frame,
  but the tab and its head go on naming the first. That page cannot hand
  words to a thread or act: Lanes takes a draft or an act only from the page
  its tab opened, which main reads off the frame's own address
  (`checks/artifact-draft.js`, `checks/artifact-act.js`).
- **One press, one act.** A page that would write two lines for one click —
  a task ticked and a note on it — gets the first; the second is refused.
  And a page cannot act from the keyboard alone: a key does not count as a
  press, so a page driven only by keys cannot act at all.
- **A press proves a press.** An act is taken only just after somebody
  pressed on the page, not on what: the page decides what a press asks for.
  Whatever reads the log should apply only what it expects
  ([Acting from the page](artifacts.md#acting-from-the-page)).
- **A page hears back only while it is on screen.** How its acts stand is
  asked once a second while the artifact is in front, and on its next load
  otherwise; a reader's status written while the page is behind another tab
  reaches it when it comes back.
- **An action log is never moved or deleted by Lanes.** It stays at the
  artifact's old path when the artifact moves or goes, each line naming its
  artifact; clearing it out is its reader's, or yours.
- **What a page keeps follows its path.** Moved or renamed outside Lanes, a
  page starts from nothing, and what it kept stays at the old path until its
  comments are attached to it from ⌘K — and not even then, if the page has
  kept something of its own since. A page Claude writes again at the same
  path finds what the old one kept, though it may no longer read it the same
  way.
- **A page nobody has touched keeps nothing.** `state.set` waits for a press,
  a key or the wheel on the page in this load; a page that wants to keep
  something as it opens cannot. And a key does count: a page that took the
  focus keeps what you typed into it, in its own file, which only it reads
  back and which goes nowhere.
- **A state file that does not read stops a page keeping anything.** Lanes
  never writes over one, nor resets it; the line under the head says so, and
  the file is yours to mend or delete.
- **Every page and text file is served as UTF-8**, whatever charset a page
  says.
- **No `eval`.** A page's scripts may not build code from strings
  (`'unsafe-eval'` is not in its policy), so a library that does will not run.
- **An artifact cannot be renamed, moved or trashed from Lanes yet,** and the
  rail lists only the starred ones; ⌘O and ⌘K list them all. So a comment's file follows
  an artifact only as far as the artifact stays where it is: moved outside
  Lanes — in the Finder, by Claude's `mv` — its comments stay at the old path.
- **With the caret in an artifact's page, only some of the app's keys reach
  the window.** A key pressed there is the page's first: ⌥⌘M and ⌥4 are passed
  on always, and the window's own chords — ⌘K, ⌘O, ⌘T, ⇧⌘T, ⌘N, ⌘1–⌘9,
  ⌥⌘1–⌥⌘9, ⌘[, ⌘], ⌃⇥, ⌥1, ⌥2, ⌥3, ⌥5, ⌥6, ⌥0, ⌥⇥ — when the page did not take them
  for itself; the menu's keys (⌘W, ⌘R, ⌘Q) work anywhere. ⌘F, ⌘E and the rest
  work again once you click outside the page. A page can say ⌥⌘M or ⌥4 with no key at all; the other
  chords are heard only while the page holds the caret.
- **A click on the page does not close an open comment field**, as a click
  anywhere in the window does; esc does.
- **A page is kept standing only while its pane is on screen.** The last
  four pages a pane has shown stay up behind their tabs; but with one pane
  on screen and the other brought forward (⌥⇥), the pane out of sight is
  taken down whole, and its page loads again when it comes back. Kept pages
  go on running their scripts out of sight.
- **The whole window (⌥3) keeps the top bar.** The window's controls and the
  place to drag it live there; for the screen itself, put the window in full
  screen as well (⌃⌘F).
- **With a page's header hidden, or the whole window given to it, comment
  mode has no button.** The line that holds *comment* is what folds away;
  ⌥⌘M still turns comment mode on, and words selected still offer *COMMENT*.
- **A starred page that is moved or renamed drops out of the Pages bar.** A
  star is kept by the page's path; the page found at a new path is a page not
  starred until it is starred again, and its snapshot is taken anew.
- **A snapshot is only as fresh as the last look.** The Pages bar's cards show
  a page as it was when it was last in front with the window in front; a page
  that changes while you are elsewhere shows its old look until you see it
  again. Snapshots are of the window, so a page's content scrolled out of view
  is not in its card.
- **"Changed since you sent this" goes by the page's own file.** A sent
  comment's page written since says so; a change to a stylesheet or script it
  loads does not.
- **The thread a comment goes to is the one that last wrote its page by
  Lanes' index**, which learns from transcripts on its sweep: a thread that
  wrote the page a moment ago, from a terminal, is found once the sweep after
  it has read its transcript.
- **A pin's own click is not driven by a check.** The pins are drawn where the
  page cannot reach them, and so can the check not; what a pin says when it is
  pressed — open this comment — is held by `artifact-spoof.js`, which forges
  it.

## The graph

- **A markdown link to a note is not a line.** The graph, LINKED FROM and a
  note's Backlinks count `[[links]]`, the note index's one map;
  `[beds](projects/garden/beds.md)` is followed when clicked, in a note and in
  a thread, but nothing counts it.
- **Artifacts are not in it** — notes only, and threads when asked for.
- **Where the notes stand is kept for the session.** The next launch lays the
  vault out again — the same way for the same vault, since the layout's
  chance is seeded — and a note you dragged is back where the layout puts it.
- **A thread is drawn to at most eight notes**, the ones its details list as
  NOTES IN CONTEXT, and a thread of several paths to the notes of the first.
- **It is one image to VoiceOver.** The canvas says how many notes and links
  it draws; the notes on it are reached by ⌘F, by MOST LINKED and by the
  panel's rows, not one by one on the canvas with the keyboard or a screen
  reader. ↵ and esc act on the note picked.
- **Past 1,500 linked notes the keystones are estimated.** The ways counted
  are the shortest ways from 400 notes, chosen the same way every time, rather
  than from every note; the keystones of a big vault are the same from one
  launch to the next, and the shares the panel gives are close, not exact.
- **Edited is the file's time.** *week*, *month* and *quarter* go by when the
  file last changed on disk, which a sync or a copy can move, not by when you
  last wrote in it.
- **Clusters are found afresh.** Cut by clusters, the groups are worked out
  from the links each time the vault changes; a link written can move a note
  to another cluster, and a cluster's name is its most linked note's title, so
  it changes when that note does.
- **Tried at three thousand notes.** `checks/graph.mjs` times a vault that
  size; a far bigger one has not been tried, and every note is drawn at every
  zoom.

## Checks

- **Eight checks spend real turns** (`live` in `checks/manifest.json`) and
  are run only with `--live`: `branch`, `images`, `path-ticks`, `paths-live`,
  `resend`, `thread-text` and `title-tools` — and `title-late`, which is
  skipped as well (below). They were not run for this release. (`models` and
  `title` run on the stand-in CLI, which answers the model check and the
  namer.)
- **Two checks are skipped** (`skip` in the manifest), so not even `--live`
  runs them:
  - `signin-turn.js` wants the real CLI refusing a token in the shape the CLI
    writes, which no stand-in reproduces honestly.
  - `title-late.js` wants a hand-built transcript with no `ai-title` line —
    the thread fixture's has one — and spends a real turn.
- **One manifest entry is one run.** `limit-live.js` against the `fault`
  stand-in and `usage-live.js` at 0.75, 0.93 and in the dark theme are run by
  hand, by editing the entry or with `--seed`.
- **CI runs the driven smoke list without a promise:** a hosted macOS runner
  may have no window server to give the app, so that step may not fail the
  build.
- **`outline.js` holds the wide case only where the window gets its 1440.**
  On a smaller screen, such as a hosted runner's, the single pane is narrow,
  and the check holds it to the narrow case instead (`onePaneWide` in its
  result says which). The overlay that leaves the text where it is is then
  not checked on that machine.
- **No check installs a real update.** `update-ready.js` and `update-quit.js`
  run in development, where main writes down the install it would have
  started (`swap-plan.json`) instead of starting it; `swap.mjs` runs
  `build/swap.sh` on small bundles of its own, signed ad hoc. The packaged
  app copying `swap.sh` out, quitting and being replaced, and a
  certificate-signed install, are not run by any check.
