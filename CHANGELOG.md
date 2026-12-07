# Changelog

## Unreleased

- **The iPhone app works without your Mac.** It opens and reads what it
  keeps: the threads and notes you opened, the 30 notes edited last, any
  note you pin with *Keep offline*, and the pages you opened. Write notes,
  edit them, add photos and recordings, leave voice notes, send words to a
  thread or start one: it all waits on the phone and goes to your Mac when
  it is back, and Lanes on the Mac writes the vault as before (so Dropbox
  carries it on). The chip on Home says *Not connected · 3 waiting*; a tap
  lists what waits. A note changed on the Mac meanwhile is never written
  over: your words are kept beside it as *Title (iPhone)*. Nothing sent
  twice is made twice: the Mac remembers what each phone item was.
- **Record a meeting on the iPhone, into your vault with a transcript.**
  Put the phone on the table and choose *Record a meeting* from the dock's
  middle button. The recording goes to the phone's storage as it happens, so
  a crash, iOS closing Lanes or a flat battery keeps everything up to that
  moment; a call pauses it and it goes on by itself afterwards. Stop, and the
  recording goes to your Mac (checked against the phone's own fingerprint of
  it) as a note in your phone notes folder that plays it, lists the moments
  you marked, and then gets the transcript, written out on the phone with
  timestamps. With the Mac away, it all waits on the phone and goes when it
  is back; the phone keeps its copy thirty days after the Mac has it. To
  throw a recording away instead, the ⋯ at the top right of the recording
  screen has *Discard recording…*, which asks once more before it deletes.
- **The dock's middle button starts things.** A tap starts a new thread by
  voice at once; hold it (or push it up) for a short list: type a thread,
  write, say or photograph a note, record a meeting, call Lanes. Home is its
  own tab now, Settings a gear at the top of Home, and Home opens with a
  greeting, a sentence on what goes on, and tiles that jump to it.
- **Dictation on the iPhone keeps up with you.** Words now show about as
  fast as you speak: the phone listens with one speech model at a time, set
  for live speech, and loads it when Lanes opens rather than when you tap
  the mic, so a dictation from the widget or the Action button no longer
  falls back to the older recogniser. Set to German and English, it starts
  in the language you spoke last, hears your first words again in both and
  moves the whole note over if the other is clearly surer; DE/EN does the
  same by hand. Stop or send and your last words still go in, a moment
  later, instead of being cut off. Words that change as the phone thinks
  again change in place instead of being taken back and retyped. Settings →
  Talking says which engine listened last.
- **Lanes says when an update is ready, going in, and in.** *Update ready ·
  goes in when you quit* now sits in the status bar, where it shows with the
  rail open or shut; pressed, it opens to what the update brings and *Restart
  now*. Quitting with one ready, the window goes and a small panel says
  *Installing the update* until Lanes closes: the slow part, the copy of the
  new app and its check, happens then, so the install after it takes about a
  second and opening Lanes again straight away no longer makes it give up.
  The next launch says *Updated · N changes* in the status bar for a few
  minutes, or, if the update did not go in, why, and that it goes in at the
  next quit.

- **A page's link to a note shows the note first.** Clicking a note link on
  an artifact (a dashboard, a board) brings the note up in a card over the
  window, as it is on disk now, and leaves the page where it was. *Open* (↵)
  takes it to a tab; esc or a click beside the card puts it away. A ⌘-click
  still opens the note in a tab at once. See
  [docs/artifacts.md](docs/artifacts.md).
- **Lanes on your iPhone.** Settings → iPhone lets the new iPhone app in: a
  remote for this Mac that lists your threads, reads them, talks into them by
  voice and reads the answers aloud, starts new ones in a lane, says yes or
  no to a Guarded question and leaves voice notes in your inbox. Every thread
  still runs on the Mac. The link listens only on this Mac's Tailscale
  address and only for the phone you paired, by scanning the code Settings
  shows; *Pair another iPhone* cuts the last one off. A turn from the phone
  tells the thread you are on the go, with your own rule when you write one.
  See [docs/settings.md](docs/settings.md#iphone) and
  [PRIVACY.md](PRIVACY.md#the-network); the app is in `ios/`.
- **Artifacts on your iPhone.** The phone's dock is now Threads, Notes,
  Home, Artifacts and Settings. Artifacts lists the vault's pages, Home and
  the starred ones first, and opens them full width with a strip to go back
  and forth and a navigator to find the rest. A page acts, keeps state and
  hands words to a thread there as it does in the pane. A page can have a
  phone version beside it (`name.mobile.html`), and threads are told how to
  write one: [docs/mobile-pages.md](docs/mobile-pages.md). A thread on the
  phone shows the notes it worked on, and a note the threads that worked on
  it.
- **Talk, then get on with things (iPhone).** A thread's composer has a mic
  for a voice message, and Home's main button sends one into a new thread;
  the call moved to the thread's bar and a small button on Home. After you
  send, the phone goes back to where you were, and a banner and an
  *Answered* tag say when that thread answers. Locked, the phone holds on
  for up to 30 minutes and reads the answer to you when headphones are in;
  one AirPods press starts your reply and the next sends it. Reading aloud
  now shows on the lock screen, with play, pause and 30 seconds back and
  forward. Switches in the phone's Settings → Answers.
- **Star artifacts from your iPhone, and a calmer Home.** ☆ in a page's bar
  on the phone, or a long press on its card, stars it in the Mac's own
  stars: the rail, ⌘O and ⌥⌘1–9 have it at once, and Start on the phone
  takes it too. Home's big talk card is now one line, **Talk to Lanes**,
  that stays at the top while you scroll; the lane, the call and a voice
  note are in its menu.
- **Pull up to refresh a thread (iPhone).** At the end of a thread, pull up
  and let go to read it again from the Mac. The thread on screen is also
  read again each time the link comes back, so one left open while the
  phone slept no longer stays as it was.
- **Notes as Lanes writes them, and a reader you can steer (iPhone).** Notes
  on the phone now draw what the Mac draws: callouts, tables, tasks, nested
  lists, numbered steps with their status, folds, embedded notes, highlights
  and comments. Links of every kind are amber with a dotted line under them,
  and a `[[wiki link]]` opens its note. While a note or an answer is read
  aloud, tap the reader's pill for pause, 30 seconds back or on, a line to go
  anywhere and the pace (0.8× to 1.5×). Press and hold a paragraph to read
  from there, or tap one while it reads. A long note no longer stops halfway:
  long paragraphs go a few sentences at a time, the next ones are fetched
  ahead, and a reading that goes quiet without a word from iOS picks up again.
- **Long voice notes on your iPhone.** Dictating into a thread, a new
  thread or a voice note now listens until you stop it, for up to 30
  minutes, through pauses of any length, with a clock beside the bars. The
  screen stays on while it listens. If listening stops by itself (a call,
  the microphone going away, 30 minutes), the phone pings, with a buzz and
  three falling notes, and says why; every word heard stays in the box,
  unsent. What you wrote or said and did not send is kept on the phone: a
  thread's composer has it when you come back, even after the app was
  closed, and so do a new thread and a voice note unless you tap Cancel.
- **German or English, told apart by itself, and words that flow (iPhone).**
  Dictation now tells which of the two you speak: once a sentence has a few
  words, Lanes hears it again in both and, when the other language is
  clearly surer, writes the sentence anew in it and listens on in that one.
  A DE/EN button while you dictate shows the language and switches it by
  hand. Settings → Talking → I speak has German and English (the default),
  English only and German only; a call listens in the language last heard.
  Heard words now flow in a letter at a time with a soft edge, instead of a
  word at a time.
- **Quick notes on the iPhone.** A new note opens with the keyboard already
  up: from the Notes tab, a home screen and lock screen widget (today's date,
  and write, say it or photo), a Control Center and lock screen button, Siri
  and the Action button (*New note in Lanes*, *Say a note in Lanes*), and the
  menu on the app's icon. Done closes it at once: the phone keeps the note and
  sends it, now or when the Mac is back. The date and time go under its title
  in italics, and the place when Place is on (Settings → New notes); a note
  from the phone carries `source: iPhone` and your tags (`phone` unless you
  choose others) in its header, with when it was begun and, with Place, the
  spot to about 100 m. A tap on a mark over the note leaves it out of that
  one. Lanes on the Mac writes the header (it needs this update), and a note
  sent twice is made once. In the Mac's rail a note started on the phone
  carries a small phone, and a note made or changed on the phone shows up
  there at once rather than at the next change on the Mac.
- **Notes on the iPhone, written there too.** *Edit* on a note writes it on
  the phone, saved to the Mac as you type and never over a change made on
  the Mac meanwhile: then the phone asks whether to keep both, use its words
  or use the Mac's, and keeps them until you choose. Markdown is styled as
  you type, a bar over the keyboard adds a heading, bold, italic, a task, a
  bullet or number, a quote, a `[[link]]` or code, and return in a list
  starts the next item (or ends the list on an empty one). Photos (camera or
  library) and recordings go into the note: kept in `attachments/` beside
  it, embedded as `![[…]]`, shown as pictures and players on the phone and
  in the note on the Mac; a recording can bring what you said along as
  words. A new note is one field now, its first line the title. Dictation
  writes where the cursor is.
- **A calmer iPhone app: a composer like Claude's, new notes, quiet in silent
  mode.** A thread's composer is one field with a small mic inside and the
  send arrow once you have written something; no big mic button beside it.
  While you talk, your words fill the same field over a slim line with the
  level, the time, DE/EN and stop. After you send, you stay in the thread
  (the *Go back after sending* setting is gone), and a new thread opens once
  the Mac has started it; its Send says *Sending…* meanwhile. **New** on Notes, or *New
  note* in Talk to Lanes' menu, starts a note on the phone: a title, then
  words typed or dictated, into the inbox or a folder you pick; Lanes on the
  Mac writes it, named by its title or its first line, and it opens. Answer
  and stop tones no longer ignore the silent switch: on the speaker they come
  with the notification or as system sounds, which silent mode and Focus
  silence; with headphones in they play in your ears as before.
- **Dictation on the iPhone, rebuilt on Apple's newer speech model.** The
  phone now listens with the model iOS 26 uses in Notes and Voice Memos:
  one unbroken stream instead of short rounds pieced together, words that
  settle as you speak, punctuation, and far better German. Lanes fetches
  the model for German and English by itself (Settings → Talking → Speech
  model says where it stands) and uses the older recogniser until it is
  there. Set to German and English, it listens in both at once and writes
  in the one it is surer of; DE/EN switches the whole note, not just the
  last sentence. Every dictation is also kept as sound on the phone for a
  week: Settings → Talking → Recordings plays one, hears it again from
  start to end, and copies the words, so nothing said is ever lost. Calls
  and AirPods replies listen with the newer model too.
- **Start a thread from Threads, and hold Home to talk (iPhone).** Threads
  has a **New** button: the keyboard comes up for a typed thread, and Talk
  in the same sheet says it instead. The sheet's head picks the lane it
  goes into. Talk to Lanes' menu on Home has *Type a new thread* too.
  Pressing and holding the middle button of the dock opens Talk to Lanes
  from any tab, listening at once; a tap still goes Home.
- **New-tab links in pages work on your iPhone.** A page's link to a note
  or another page with `target="_blank"`, or a `window.open`, now opens it
  on the phone as it does on the Mac; before, a tap on one did nothing.
- **The phone rules keep themselves current.** Lanes ships
  [docs/mobile-pages.md](docs/mobile-pages.md) and writes it into your folder
  as `.lanes/mobile-pages.md` each time it starts, and every thread is told
  to read it there before it writes a phone version. Nothing to paste: when
  the rules change, the next update brings them to every thread.
- **Continue on your phone.** The phone sign in a thread's head opens the
  thread to the Claude app on your phone: Lanes asks the thread's Claude Code
  process to turn Remote Control on, and the session appears in the app under
  Code. Write on either side — it is one process, so nothing splits — and
  turns from the phone show up in Lanes as they happen. A card over the
  composer has the link and **Turn off**; Lanes has to stay open and the Mac
  awake. See
  [docs/threads.md](docs/threads.md#continue-on-your-phone).
- **ElevenLabs' voices come with a real account.** A key ElevenLabs took
  still said *ElevenLabs did not answer as expected*: Lanes read only the
  first 2,000 characters of each answer, and an account's list of voices runs
  to tens of kilobytes, so it never arrived whole. Answers are read whole now.
  And when ElevenLabs does refuse, Settings shows what it said — the status
  and its own message — under the reason, and the status bar's notice keeps
  them in its tooltip.
- **Threads from your phone, met in Lanes.** A session started on the phone
  into the vault — which the Claude app on this Mac runs — has a phone sign in
  the rail, and while the Claude app is running it, its dot wears a ring and
  the pane follows along as turns arrive from the phone. Lanes no longer sends
  into a thread something else is running, which split it in two: a note over
  the composer says where it is running and offers **Write in a copy** (a path
  of the thread, your draft carried over) and **Open on claude.ai**; it goes
  once the session ends there. See
  [docs/threads.md](docs/threads.md#threads-from-your-phone).
- **A German thread is read in German to the end.** The language of a turn was
  told from all of its text, code included, so a German answer with a code
  block or an English log in it was read with an English voice from there on —
  halfway through a thread. Code, addresses and paths no longer count, a
  paragraph keeps its turn's language unless it plainly is the other one (a
  quotation), and a turn too short to tell takes the thread's language rather
  than the app's. Notes the same.
- **Read aloud in ElevenLabs' voices, if you want them.** Settings →
  Interface → Read aloud → Voices: ELEVENLABS, paste your API key, and notes
  and threads are read in voices of your account's instead of the Mac's — one
  for English and one for German, picked from your own list with *Try*, and
  the model: Multilingual v2, v4 or Flash v2.5. The player, the washing and
  the speed are the same. Off by default; with it on, each line being read is
  sent to ElevenLabs — its words and a little of the lines either side,
  nothing else — through `curl`, which may
  go nowhere but `api.elevenlabs.io` over https; Lanes' own code still makes
  no network call. The key is kept encrypted with the Keychain and never shown
  again but its last four characters. A line heard once plays from the Mac
  after, at no cost, and when ElevenLabs refuses or cannot be reached, the
  Mac's voice reads on and the status bar says why. See
  [PRIVACY.md](PRIVACY.md#the-network).
- **Read aloud says why it sounds thin, and how to fix it.** A Mac comes with
  only small voices — Samantha and Anna in their smallest form — and that is
  what reading aloud was using. Settings → Interface → Read aloud now says so
  when that is all a language has, names Apple's free Premium voices worth
  downloading (Ava or Zoe for English, Petra or Anna for German), says where
  macOS 26 keeps them (Read & Speak, ⓘ beside System voice), and *Open voice
  settings* takes you there. Once Lanes is reopened, Automatic reads in the
  new voice: any voice a Mac does not come with now ranks above the small
  default, whatever the Mac calls it.
- **Read aloud: notes and threads, in the Mac's own voices.** A play button
  beside `pdf` reads a note from its title down — or the words selected in it
  — and every message's play button, beside `copy`, reads a thread from there
  to the end, saying who speaks as it crosses into the next turn. Edit →
  Speech → **Read Aloud** (⌥⌘R) pauses and goes on from anywhere, and with
  nothing being read reads the pane in focus: its note, or the thread's latest
  reply, following one still being written; ⌥⌘. stops. What is read is what
  the page shows: a link by its label, an address by its site, and no code,
  images or front matter. While it reads, the status bar is the player — back
  and on a paragraph, pause, speed, stop, and ⌖ to go back to where it is
  reading — the paragraph being read is washed, and the pane follows it while
  you do. Each note is read in a voice of its language, German or English,
  picked from the Mac's own (Settings → Interface → Read aloud has a voice for
  each, and the speed). Nothing is sent anywhere.
  See [docs/notes.md](docs/notes.md#reading-a-note-aloud).
- **The rows of actions are signs.** Under each message, copy, read aloud and
  fork (or edit and resend on yours) are small icons now, named in their
  tooltips; a note's bar has play, pdf and copy the same way.
- **Copy link to this note, from a right-click.** Wherever a note shows — a tab,
  a rail row, the details panel, the graph, a link to it in a thread or a note
  — its right-click menu copies the note's file, whole
  (`/Users/you/Notes/projects/garden-plan.md`), for a thread, a terminal or the
  Finder's *Go to Folder*; and *Copy as a [[link]]* copies the link the
  editor's `[[` would write, `[[garden-plan|Garden plan]]`. The row says
  *Copied*, then the menu goes. A page's tab copies its file too, and a path's
  own menu has *Copy path*. A right-click on a link while writing now opens
  the menu it has in READ, where before it did nothing. See
  [docs/keys.md](docs/keys.md).
- **The Pages bar: your regular pages, in a place of their own.** ⌥6, or the
  Pages chip in the top bar, brings a bar out from the window's right edge
  with a card for each page you starred — a snapshot of how it last looked,
  its name, folder, when it changed and its key — home first, the page in
  front ringed, and the pages changed lately under them, a ☆ on each.
  A click, ↵ or a digit opens one. Drag a card, or ⌥↑ ⌥↓, to put them in your
  order, which is the order ⌥⌘1–9, the rail and ⌘O count in now. **Pin it**
  and it stays at the edge as a slim strip of tiles, one per page, a click
  away — with the page given the whole window (⌥3) too. The pages you keep
  stay running behind their tabs once shown, however many others you open.
  The snapshots are taken by Lanes of its own window while you look at a page,
  kept in its own folder, and never leave the Mac. The old Pages menu is gone
  into the bar. See [docs/artifacts.md](docs/artifacts.md#the-pages-bar).
- **A first run sets Lanes up.** Instead of one folder dialog, a first launch
  opens a setup window of eight short screens: the language; Claude Code —
  whether it is installed and signed in, with the command to copy if not —
  and how much Claude may do without asking; the folder; for an empty one, a
  few starter folders (inbox, projects, daily, people, templates; in German
  Eingang, Projekte, Tagesnotizen, Personen) and up to three things you are
  working on, each a folder and a lane, or for a folder with notes, which of
  its folders become lanes, with nothing moved; who you are and how you like
  answers, kept in `about-me.md` and imported by `CLAUDE.md`; six skills to
  start with, ticked for what you said you do (`get-to-know-me`,
  `daily-note`, `inbox-sort`, `weekly-review`, `meeting-notes`,
  `make-page`); and the look, with **Lanes UI**, one design for the HTML pages
  Claude writes, copied into `ui/` from the app. Nothing is written until the
  last screen, which lists every file first, and nothing is ever written over;
  in `CLAUDE.md` setup writes only between its own marker lines. Lanes then
  opens on *Start here* with `/get-to-know-me` waiting in a new thread.
  *Set Up This Folder…* (the Lanes menu) and Settings → Notes & lanes →
  *Set up…* run it again on the folder you have. See
  [README → First run](README.md#first-run).
- A new window in German no longer names its first blank thread *New thread*.

- **Lanes speaks German.** Every word the window says — menus, Settings, the
  rail, the composer, ⌘K, the graph, dialogs, dates and times — has its
  German, in the du form. **Language**, in the panel ⌘, opens and in
  Settings → Interface, offers SYSTEM (the default: German when the Mac lists
  German before English), ENGLISH and DEUTSCH, and a pick switches the window
  and the menu bar at once. Notes,
  thread titles and what Claude writes are left as they are, and what Lanes
  sends to Claude stays English. With it, the rail's count breaks at its dot
  rather than mid-phrase, ⌘K's sort goes under the kinds when they leave it
  no room, instead of being cut off, and the ⌘, panel scrolls in a window too
  short for it rather than losing its foot. See
  [docs/settings.md](docs/settings.md#safety-skills-interface).
- **Pages can be starred, and opened a key away.** ☆ in a page's head, *Star
  this page* on its tab, or ☆ in the new **Pages** chip in the top bar keeps
  a page: it is a row under PAGES in the rail's Starred, at the top of Pages
  and of **⌘O** (the palette on the vault's pages), and **⌥⌘1–⌥⌘9** away, in
  the order starred. Pages also lists the pages changed lately. ⌘O and
  ⌥⌘1–9 work with the caret in a page, and so do ⌘[ and ⌘]. See
  [docs/artifacts.md](docs/artifacts.md#bookmarks).
- **One way to maximise a page, and the tab row always there.** ⌥3, or ⤢ at
  the end of the tab row, gives the page the whole window — the rail, the
  thread pane and the status line go, its head folds — and the tab row stays,
  so every tab and its ✕ are a click away. It stays while you switch tabs,
  close one, or open a page from Pages, ⌘O or ⌥⌘1–9; ⌥3 again, ⤡, ⌥1, ⌥2 or
  opening a thread gives the window back. The old whole pane, with its tab row
  that only slid in when the pointer rested at the top and ↻ ⤡ ✕ floating over
  the page, is gone: *Hide the header* on a page's tab menu folds its head per
  page, as it did, and keeps the tab row. See
  [docs/artifacts.md](docs/artifacts.md#opening-one).
- **The bar over a page's top is gone.** A note scrolled past its head shows a
  slim bar with its title; brought in front of after it, a page or the graph
  kept that bar latched over its top, where the tab row is, so the pane looked
  as if its tabs had gone. The bar now belongs to the tab that scrolled.
- **The tab keys work with the caret in a page.** ⌘T, ⇧⌘T and ⌘N typed
  with the caret in a page now reach the window, as ⌘1–⌘9 and ⌃⇥ already did,
  and every key a page passes on acts on the page's own pane. Before, a click
  into a page while another app was in front left the window thinking the
  thread pane was the one you were in, so ⌘1 and ⌃⇥ switched the thread's
  tabs instead. See [docs/artifacts.md](docs/artifacts.md).
- **A page can open a note.** A link on an artifact's page to a note of the
  vault, written as a plain address (`href="plan.md"`, `../notes/a.md`), opens
  the note in a tab beside the page, as the same link in a note would. Before,
  Lanes stopped it and nothing happened. A note in a hidden or skipped folder,
  or one that is not there, still opens nothing; an `obsidian:` link still
  opens nothing either. See [docs/artifacts.md](docs/artifacts.md#the-sandbox).
- **A page can ask for a task deleted.** `delete` joins what
  `window.lanes.act` takes: an item and a label, nothing else. Like the other
  six, Lanes only writes the line down; the reader decides what deleting means
  and does it. Before this, a page that sent it was refused with *field action*.
- **A page can hand words to its thread.** `window.lanes.draft(label, text)`,
  called by an artifact's page just after you press something on it, puts the
  words in the thread's composer as a chip, unsent — *FROM PAGE*, the label,
  the file and every word — for you to read and send with ↵. Claude reads
  them as the page's, by its path. A page cannot do it without a press, by
  taking the focus, or more than once a second, and Lanes never sends them.
  Only the page the tab opened can: one a link inside it led the frame to
  cannot. A page that replaces `Function.prototype.call` before the port
  comes does not catch it: the agent calls nothing through what the page can
  replace. See [docs/artifacts.md](docs/artifacts.md#sending-them-to-claude).
- **A page can ask for something done, and Lanes writes it down.**
  `window.lanes.act(intent)` — a task done or undone, deferred or moved to a
  day, a question decided, a note on an item — called by an artifact's page
  just after you press on it, is one line in that page's own action log,
  `.lanes/actions/<its path>.jsonl`, for a reader you run to apply. Lanes does
  none of it and sends nothing. One press is one act; the intent is read
  strictly and refused, naming the field, rather than cut; main mints the id
  and the time and derives the path, which the page never names; and at
  1 MiB the log is shortened by what its reader's status file has settled.
  The page hears back without a reload: `window.lanes.onStatus(cb)` tells it
  each act and how the reader says it stands, within about a second of the
  reader writing, and whole after every load; the line under the head says
  *3 waiting*, and the details count the actions and open the log as text.
  See [docs/artifacts.md](docs/artifacts.md#acting-from-the-page).
- **A page keeps its place through a reload.** `window.lanes.state.set(obj)`
  keeps one plain object of up to 64 KiB for the page, in
  `.lanes/artifact-state/<its path>.json`, and `state.get()` hands it back —
  to that page alone, after any reload, Claude writing the page again
  included. Only once you touched the page since it loaded; at most one write
  a second, the newest winning; never over a file that does not read, which
  the line under the head names. The details say *State* and its size, with
  *reset*, which asks first. See
  [docs/artifacts.md](docs/artifacts.md#what-a-page-keeps).
- **Home: one artifact always a key away.** *Use as home* on an artifact
  tab's menu puts a house in the top bar's right-hand corner; it, and ⌥4,
  bring that page back on the right — opened, or its tab brought forward. In
  front already, the page goes back to its top without a reload, and
  `window.lanes.onHome(cb)` tells it, to show its overview; that press counts
  as a press on the page for what it keeps. ⌥4 works with the caret in a page
  too. A home gone from the vault opens a tab that says so. Settings › Interface names it, with *Clear*. See
  [docs/artifacts.md](docs/artifacts.md#home).
- **An artifact reloads from a button, and can take the whole pane.** At the
  end of the pane's tab row, while an artifact is in front: ↻ loads its page
  again there and then (so does ⌘R now; with no page in front it still loads
  the window), and ⤢ folds away the tabs, the head and the line under it, so
  the page fills the pane, with ↻, ⤡ and ✕ faint over its corner — ⤡ brings
  them back, ✕ closes its tab. The page is not reloaded by the switch. Each
  page is drawn the way it was last left, so a dashboard stays full and any
  other page opens with its head; rest the pointer at the pane's top edge and
  the tab row slides in over the page. See [docs/artifacts.md](docs/artifacts.md#opening-one).
- **⌥3 gives an artifact the whole window.** The rail, the thread pane and the
  status line go with its tabs and head, at once and without a reload; ⌥3
  again, ⤡, or ⌥1/⌥2 gives the window back exactly as it was, and so does
  closing the page. With no artifact in front, home comes forward to take it.
  The graph moves to ⌥5.
- **The window's keys work with the caret in a page.** ⌘K, ⌘1–⌘9, ⌃⇥, ⌥1,
  ⌥2, ⌥3, ⌥5 and ⌥⇥ typed on a page reach the window unless the page takes
  them for itself, and a click on a page makes its pane the one ⌘W closes a
  tab in — it used to close the tab in the pane clicked last, often the
  thread's.
- **Coming back to a page is instant.** The last four pages a pane has shown
  stay standing behind their tabs, so a page brought forward again is as you
  left it — not loaded again, no blank sheet — and one whose file changed
  meanwhile has already been loaded again out of sight.

## 0.2.0 — artifacts, comments on them, and the graph

Pages Claude writes open beside your notes, take comments that go back to
Claude, and the vault can be seen whole. Update a clone with `git pull`, or
from inside Lanes with *Check for updates*; the README's *Updating* says the
rest.

- **The graph.** ⌥3, the top bar's new chip, or `graph` in ⌘K opens the
  vault as a graph on the right: every note a dot, every `[[link]]` between
  two notes a line — the links LINKED FROM is read from — and each lane's
  notes on a ground of their own, or cut by top-level folder, by the clusters
  the links draw, or not at all. No two dots or names overlap, a big vault
  stands evenly zoomed out rather than in beaded circles, the notes with
  no links wait on a shelf underneath, and moving the pointer over it eases
  the light in and out and leaves the other names where they are. The
  **keystones** — the notes most shortest ways run through — are drawn in
  teal, the one colour the graph adds, and each **island** of notes linked
  only to each other is drawn round. A panel beside it gives the vault's
  shape, its keystones, islands and the links between lanes; a click picks a
  note and the panel gives its links each way, the notes it shares neighbours
  with, how far it reaches, and with ⇧-click the shortest way to another.
  SHOW steps back a lane, the notes not edited lately, or all but the picked
  note's near neighbours. A double-click or ↵ opens a note in place, and ⌘[
  comes back to the picture as you left it; ⌘-click gives it a tab of its own.
  Threads can be drawn beside the notes they worked on; ⌘F finds by name. See
  [docs/graph.md](docs/graph.md).
- **Artifacts.** An `.html` page in the vault — usually one Claude wrote —
  opens on the right, drawn by its own page in a sandboxed frame: from a link
  to it in a reply or a note, from *open* on the Write or Edit row that wrote
  it, or from ⌘K's new ARTIFACTS. It follows its file, and the files it loads,
  while on screen: a change is on screen within two seconds, scrolled where it
  was. Its page reaches nothing beyond the vault unless you switch on Settings
  → Safety → *Let artifacts load from the web*, off on a new install; Lanes
  itself still sends nothing. See [docs/artifacts.md](docs/artifacts.md).
- **Claude writes artifacts where Lanes can open them.** Every thread is
  told, in a few fixed lines added to Claude Code's system prompt, that Lanes
  draws an `.html` file of the vault on the right and that an *artifact* here
  is such a file: asked for one, or for anything to look at, Claude writes it
  in the vault and links it in its reply, and a click opens it. It no longer
  publishes the page to claude.ai, whose links Lanes cannot draw, unless you
  ask; handed such a link, it can save the page into the vault. See
  [docs/artifacts.md](docs/artifacts.md#how-claude-makes-one).
- **Comments on artifacts.** Select words on an artifact's page, or pick a
  part of it in comment mode (*comment*, or ⌥⌘M), and write a comment in
  Lanes' own field. Lanes keeps it in the vault, in `.lanes/comments/`, never
  in the page; finds it again whenever the page changes, by its element or by
  its words, and pins it, or calls it loose. A page can open the field, and
  nothing else.
- **Comments sent to Claude.** *Send →* on a comment puts it in a thread's
  composer — the one attached to the artifact, else the one that last wrote
  it, else a new one — and ⇧↵ sends it at once; *go through* sends every open
  one to a new `Comments · <title> · <day>` thread. Claude reads where on the
  page each is; the thread draws it as a block naming the artifact. A sent
  comment whose page changed since says so. ⌘K's COMMENTS lists every
  artifact's comments beside the notes', and attaches those left behind by a
  move outside Lanes to the artifact in front.
- **The window's channels answer its own page only.** Every IPC handler asks
  first whether the message came from a window's main frame; a frame inside
  it is answered with nothing.
- **A fence around the session.** Every request for the web any page makes is
  put to one rule before it goes: the dev server in development, an
  artifact's `https:` with the switch on, nothing else.
- **⌘K's ↵ opens the row that is drawn**, even when the list changed under the
  open palette a moment before.
- **Updating, written down.** The README says how to hear of a new version
  (*Watch → Custom → Releases* on GitHub) and how to take it: `git pull`, and
  with `npm run follow -- on main` turned on, that is all of it.
- **Settings says which Lanes this is.** The foot of the ⌘, panel, and of
  the full Settings' rail, shows the version — `Lanes 0.2.0` — beside the
  build it came from.
- **Check for updates, in the app.** Settings (⌘,) → *Check for updates*
  fetches your branch's upstream — `origin/main`, for a clone of GitHub — into
  follow's own clone, builds it when it is newer, and says what it found; the
  rail then says *Update ready*, and *Restart now* installs it. Your checkout
  is left as it is. It needs `npm run follow -- on main`, and is the one thing
  Lanes starts that reaches the network, only when pressed.

## 0.1.0 — first public, source-only

The first version anyone but its author can run. There is no download: you
build it yourself (`npm ci && npm run dev`, or `npm run pack` for an app signed
locally or ad hoc). macOS only, with Claude Code installed and signed in;
tested with Claude Code 2.1.285.

What is in it:

- **A workspace of threads and notes, side by side.** Threads on the left,
  notes on the right, always; both drawn by one document engine. Threads are
  your own Claude Code sessions, run through your `claude` CLI in the vault's
  folder — including ones started in a terminal.
- **Notes you write in place**, with WRITE and READ over one file, measured
  against iA Writer.
- **Your folder, chosen at first launch.** *Choose a folder…*, *Use the
  sample* or *Quit*; changed later in Settings → Notes & lanes, which
  relaunches, and asks first while a turn is running. The sample vault ships
  with the app (`fixtures/sample-vault`) and is copied into a folder you pick,
  as `Lanes Sample`; to a setup with no lanes or read-only folders yet it
  brings two lanes, Garden and Kitchen, and `inbox/` read only.
- **Lanes are yours.** None by default. Each is a name and a vault folder, set
  in Settings → Notes & lanes: added from the vault's top two levels of
  folders, renamed in place, ordered as the rail shows them, and deleted only
  after saying how many threads it leaves unassigned. A thread is filed in the
  lane whose folder holds the notes it worked on, the deepest folder winning;
  a skill named `<lane>-…` belongs to that lane. No folder names are assumed.
  Read-only folders are a setting (none by default), and new notes go to a
  folder you choose (the vault root by default). `_templates/` is kept out of
  *related*.
- **Safety modes.** A new install starts Guarded; Standard and Autonomous are
  there, and choosing Autonomous asks first. Approving a refused command in
  Guarded runs the rest of that turn with `bypassPermissions` — the CLI has no
  narrower grant — and the row you approve from says the yes covers the rest
  of the turn.
- **Saved prompts, and schedules that are off until you switch them on** in
  Settings → Prompts. A scheduled run is Autonomous only if that prompt was
  confirmed Autonomous; otherwise Standard at most.
- **Hardening.** Links leave through one door; the window cannot navigate
  away; every permission but writing to the clipboard is denied; the renderer
  is sandboxed under a Content-Security-Policy that names no remote origin;
  development switches do nothing in a packaged build; one Lanes per state
  file. See SECURITY.md.
- **Updates from your own checkout, if you turn them on.** `npm run follow --
  on <branch>` builds each new commit of that branch in a clone outside your
  checkout; Lanes reads what is ready from
  `~/Library/Application Support/lanes-follow/ready.json` and says *Update
  ready* at the foot of the rail. *Restart now* — or quitting, when the build
  is known to be newer than the app — hands the bundle to `build/swap.sh`,
  which installs it only over the same app signed the same way, and one
  install at a time. Nothing is offered unless you ran it; `npm run follow --
  off` stops it and removes all it made.
- **No network calls of its own.** What you send goes through the CLI to
  Anthropic. Naming a thread the CLI has not named sends an excerpt of its
  first exchange to Haiku, with the file, shell and web tools denied. The
  `npm ci` that `npm run follow` runs, if you turn it on, is npm reaching its
  registry, not the app. See PRIVACY.md.
- **Checks.** `node checks/run.mjs` runs them: `--node` the node checks,
  `--smoke` a short list of driven ones, `--all` every driven one, each in a
  throwaway world under `/private/tmp` with a stand-in CLI. Claims are
  checked, not asserted.

Not yet:

- A signed, notarised build to download (no Developer ID yet), and Electron's
  fuses, which are at their defaults.
- An update check. Lanes asks no server for a newer version; the only update
  it offers is one `npm run follow` built from your own checkout.
- Help inside the app. The docs are the help for now.
- Any platform but macOS.
