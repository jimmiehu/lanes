# Artifacts

What an artifact is, how Claude makes one, how one is opened, how it follows
its file, how it takes comments and sends them to Claude, how its page can
hand words to a thread, what its page may and may not do, and the one switch
that lets it reach the web. Back to the
[README](../README.md).

An **artifact** is an `.html` or `.htm` file in your vault — most often a page
Claude wrote for you: a chart, a plan laid out, a small tool. It opens on the
right, where notes open, drawn by its own page, and it stays in step with the
file while you look at it. The word is *artifact* because *page* is what the
README calls a note, and *canvas* is Obsidian's.

A page in a hidden folder of the vault (`.claude/`, `.git/`, any name that
starts with a dot) or under `node_modules/` is not an artifact, and nor is one
outside the vault.

## How Claude makes one

Every thread is told what an artifact is here. Lanes starts each thread's
`claude` with a few lines added to the end of Claude Code's own system prompt
(`--append-system-prompt`, `PAGES_PROMPT` in `src/shared/artifacts.ts`), the
same for every thread and naming nothing of yours: that Lanes draws any `.html`
file in the folder beside the thread and reloads it when the file changes, and
that in Lanes an *artifact* is such a file. Asked for one, or for something to
look at — a page, a chart, a diagram, a mockup, a dashboard, a small tool —
Claude is asked to write it as a file in the vault, beside the notes it belongs
with and outside hidden folders; to keep it to one file where it can, loading
nothing from the web; and to link it in its reply,
`[Bed plan](garden/bed-plan.html)`, which opens it on the right.

A session can hold a tool for claude.ai's own artifacts, pages published
there, whose description asks Claude to publish what it makes. A link to one
of those opens in your browser, never on the right: Lanes reads nothing from
the web. So Claude is asked not to publish there unless you ask for a
claude.ai link or to share the page, and, handed a claude.ai link to bring
into Lanes, to read the page with that tool and save it as an `.html` file in
the vault. `checks/session-prompt.mjs` holds that every thread's process is
started with these words, and what they say.

## Opening one

Three roads, and each opens it on the right, in a tab of its own, with the
thread you came from left where it was:

- **A link to it**, in one of Claude's replies or in a note:
  `[the plan](garden/plan.html)`, or the same address written `file:`. A link
  to a page that is not an artifact of the vault opens nothing, and says
  *not in the vault* where it stands. A `file:` link that reaches main's one
  door out rather than the page's own handler is decided the same way: a page
  in the vault opens as an artifact, and any other file is shown in the
  Finder (see [Safety](safety.md#links-and-files)).
- **The tool row that wrote it.** A Write or Edit row naming a page in the
  vault offers *open* at its end.
- **⌘K.** ARTIFACTS lists every artifact in the vault by the title its page
  gives itself — its `<title>`, else its file name — with its path under it;
  ALL lists them too, badged ARTIFACT. A page Claude has just written is there
  once the sweep after the turn has seen it, a moment after the turn ends,
  and ↵ opens the row that is drawn, even when the list changed under the
  open palette.

`checks/artifact-open.js` holds all three.

**The tab.** Its head is one line: ARTIFACT, the folder the page lives in,
and *updated 12s ago*, and at the line's end *comment*, *show in Finder* and
*open as text*, which opens the page's source in your text editor: read,
never run. It draws no title: the tab says it — following the page's
`<title>` as the page's own script changes it — and the page says it again in
its own type. (It was four lines: the kind, the title, *updated …*, and the
line of words under them.) *updated …* opens the details: Folder, File,
Created, Edited. A
tab holding an artifact can be pinned, shown in the Finder and closed, and
⇧⌘T opens it again, and starred ([below](#bookmarks)); Lanes keeps no name of
its own for one yet, so renaming is not offered.

**Its two buttons** are at the end of the pane's tab row, while an artifact is
the tab in front. The tab row is always there, whatever is in front and however
much room the page is given, so every tab, its ✕ and the `+` are always one
click away.

- **↻** loads the page again from its file, there and then — for a page whose
  script you want to run again, or one that draws something that changed
  without its file changing. ⌘R does the same with a page in front (with
  none, ⌘R loads the window, as it always did; ⇧⌘R always does). A change to
  the file needs neither: see below.
- **⤢ gives the page the whole window** — the same as ⌥3, below. It turns to
  **⤡** while it has it, which gives the window back.

**Hide the header**, on a page's tab menu (a right click on its tab), folds
that page's head line away, so the page runs from just under
the tab row; *Show the header* brings them back. Each page keeps its own: the
state file lists the pages with their header hidden, so the page you made a
dashboard of opens that way every time, after a relaunch too, and any other
opens with its head. The frame is the same frame either way, so the switch
never loads the page again. With the head hidden, comment mode is ⌥⌘M, words
selected still offer *COMMENT*, and what the line would have said — *click what
to comment on*, a count of what was blocked — floats over the page's bottom
right corner. `checks/artifact-full.js` holds both buttons, the header hidden
and shown, and each page kept as it was left.

**⌥3 gives the page the whole window.** The right pane takes everything: the
rail, the thread pane and the status line go, the page's head folds away, and
the page runs from edge to edge under the top bar and its tab row — at once,
not loaded again. It stays while you move about in the pane: another tab,
⌃⇥, ⌘1–⌘9, ⌘T, a tab closed with its ✕, a page opened from the Pages bar or
the quick menu, ⌘O or ⌥⌘1–9 all keep the whole window. ⌥3 again, ⤡, or ⌥1, ⌥2, ⌥⇥ or ⌘\ gives the
window back exactly as it was: nothing of the window's own is changed to do
it, so the rail and the panes are where you left them. Opening a thread gives
it back too, since a thread needs the thread pane, and so does closing the
pane's last tab. With no artifact in front, ⌥3 brings [home](#home) forward to
take the window, or with no home the nearest artifact tab on the right.

**⌥0 folds the bars away** — not only over a page: the window's top bar
goes, and so does every head, so a page runs from just under its tab row,
with the thread pane still beside it or a key away (⌥2, ⌘\\, a swipe). See
[The bars folded away](keys.md#the-bars-folded-away).

**The top of the pane stays clear.** A note scrolled past its head shows a slim
bar with its title over its top; that bar belongs to the note, and never
stays behind over a page or the graph brought in front of it, where it used to
sit over the tab row as if the pane had none. `checks/artifact-pages.js` holds
this.

**The window's keys work with the caret in a page.** A click on a page puts
the caret in it, and a page is a document of its own: the window hears
nothing typed there. So the agent passes on the window's own chords — ⌘K,
⌘O, ⌘T, ⇧⌘T, ⌘N, ⌘1–⌘9, ⌥⌘1–⌥⌘9, ⌘[ and ⌘], ⌃⇥ and ⌃⇧⇥, ⌥1, ⌥2, ⌥3, ⌥5, ⌥6,
⌥0 and ⌥⇥ — whenever the page did not take the key for itself: a page with a ⌘K of
its own keeps it, and the ⌥ ones type their character in a field of the page,
as they would anywhere. The window
runs them only while the page holds the caret, so a page that merely says one
is not heard. Each acts on the page's own pane — ⌘1 is that pane's first
tab, ⌘T a new tab there — whichever pane was clicked last, since the caret is
in the page. A click on a page also makes its pane the one the window's keys
go to: ⌘W after it closes the page's tab, not the thread's beside it. `checks/artifact-window.js` holds ⌥3, the keys from a page, the
click and ⌘R; `checks/artifact-tab-keys.js` the tab keys from a page with its
header hidden, and from one given the whole window.

**A page stays standing behind its tab.** Bring another tab forward — a note,
the graph, another page — and come back, and the page is as you left it, at
once: not loaded again, its scripts still running, its place and whatever you
opened on it still there. The last four pages each pane has shown are kept
this way, out of sight; one kept page whose file changes is loaded again
behind its tab, so coming back to it shows the new page straight away, and its
tab's name follows. A fifth page lets go of the one shown longest ago, which
loads again when you come back to it, and a page whose tab is closed goes with
it. `checks/artifact-window.js` holds this too.

## Bookmarks

**Star a page to keep it a key away.** ☆ in a page's head, *Star this page* on
its tab's menu, or ☆ on a page in the Pages bar stars it, in the one store of
stars that threads and notes use. A starred page is then:

- a card in **the Pages bar**, below, and a tile on [the quick menu](#the-quick-menu)
  while it starts as it came (six at most);
- a row under PAGES at the top of the rail's Starred card, with its key;
- first in **⌘O**, the palette on the vault's pages, marked ★ with its key;
- **⌥⌘1–⌥⌘9** away, counted in the order you give them.

Opening one, any of these ways, brings it in front on the right, in the tab it
already has or a tab of its own; with the right pane given the whole window
it stays so. ⌥⌘1–9 and ⌘O work with the caret in a page too.

**The pages you keep stay running.** A starred page, and home, stands behind
its tab once it has been shown, out of sight and as you left it, however many
other pages you open after it — on top of the last four others the pane keeps
([above](#opening-one)) — so going between your regular pages is never a
load.

### The Pages bar

**⌥6, or the Pages chip in the top bar, brings the bar out from the window's
right edge**: the pages you keep, in a place of their own. ⌥6 works with the
caret in a page too, and again — or esc, or a click outside it — puts the bar
back.

- **A card for each page starred**, in your order: a snapshot of how the page
  last looked, its name, its folder and when it last changed, and its key,
  ⌥⌘1 for the first. The page in front is ringed. **Home**, when it is not one
  of them, comes first, with ⌥4; a starred page that is home has its house by
  its name.
- **CHANGED LATELY** under them: the five pages last written that you do not
  keep, each with a ☆ to keep it. **All pages…** (⌘O) at the foot.
- **A click, ↵ or the page's digit** (1–9, alone, while the bar is out)
  brings a page in front and puts the bar back. ↑ ↓ move the selection.
- **Put them in your order** by dragging a card above or below another, or
  with ⌥↑ ⌥↓ on the selected card. The order is the stars' own, so the rail,
  ⌘O and ⌥⌘1–9 count in it too.
- **★ on a card** — it shows on the card under the pointer — takes the page
  out of the bar.

**The snapshots** are taken by Lanes, of the part of its own window a page is
drawn in, while you look at it: a moment after a page you keep comes in front
or loads, every half minute while it stays, and just before the bar comes
out — and only while the window is in front and nothing is drawn over the
page, since a menu or the bar itself would be in the picture. A page that
cannot ask for one: the window takes them, never the page. Each is kept as a
small JPEG in Lanes' own folder (`page-shots/`, beside the state file), so the
bar shows your pages as they last looked after a relaunch too; nothing is
written to the vault, and nothing leaves the Mac. A page not seen yet shows its
letters on a colour of its own until it is.

### The quick menu

**Touch the window's right edge and a column of tiles slides out**: the few
things you go to most, a click away from wherever you are, over a page too. It
took the place of the Pages bar's strip. ⌥8 brings it out by keyboard.

- **Your shortcuts** first: any plugin section, plugin ritual, page, note or
  one of Lanes' actions (a new thread, a new note, search, open a page, the
  Pages bar, the graph, home, read aloud). Pages show as dark monogram tiles,
  notes as paper ones, the one in front with a small dot. Until you change the
  column it is made from what you have: each plugin's sections, home, the
  pages you star (six) and the notes you star (two), and a new thread.
- **Plugins, Pages and Notes**: resting on one opens its list to the left,
  with a search field, each row's key and a pin to put it on the edge.
- **Add a shortcut** and **Shortcuts and keys** at the foot.

**Shortcuts and keys** is the column's own panel: drag the shortcuts (or
`↑` `↓` on the grip) into an order, give each a key or take it off (`esc` stops
recording, `⌫` clears), switch on the globe for a key that should work with
another app in front, take a shortcut off the edge, and add one from a search
over everything. A key one of Lanes' own already has, another shortcut's, or —
with the globe — the Mac's, is named before it is taken: *Use it anyway*,
*Move it here* or *Only in Lanes*, or simply type another. Under them, the
menu's own key (⌥8), and how it behaves: **Opens** at the edge, after a pause
or only by key; **Names beside the tiles** under the pointer or always (a wider
column); **Tiles grow under the pointer**. *Settings → Interface → Quick menu*
has the first and a way in.

Every shortcut with a key is in the menu bar's **Shortcuts** menu too, with
*Quick Menu* and *Shortcuts and Keys…*. All of it is kept in the state file
(`edgeMenu`); the keys anywhere are registered with the Mac only while Lanes
runs, and none is a key the Mac keeps for itself.

`checks/edge-menu.js` holds the menu driven for real: the edge touched, the
Pages list, a page pinned and a key recorded and pressed, Lanes' clash and *Use
it anyway*, *Move it here*, the globe, ⌥6 typed in the composer, ⌥8 and ↓ ↵,
the Shortcuts menu's item, *Only by key*, *Always*, and what is kept.
`checks/edge-keys.mjs` holds its rules: chords, which keys can be keys, which
type a character, clashes, the column before it is changed, and what is read
from the state file.

`checks/pages-bar.js` holds the bar: ⌥6, the cards in order with their keys
and the page in front ringed, each card's snapshot read back as its own page's
colour, ↑ and ⌥↑, a card dragged, ☆ on a page changed lately, a digit, esc,
five pages kept standing, ⌥6 typed in a page under ⌥3, and the order kept. `checks/artifact-pages.js` holds the
stars, the bar from the top bar's chip, the keys and the whole window kept;
`checks/artifact-keys.mjs` the keys a page passes on, the order, the letters
and the snapshot's bounds.

## Following the file

While an artifact is on screen, the window asks main once a second for the
newest mtime among its page and every file of the vault main served it — a
stylesheet, a script, an image beside it — and asks at once when a tool that
writes files lands in a thread, or a turn ends. A change that has held for
300 ms reloads the page, and the page is put back where it was scrolled to.
A page rewritten from outside — by Claude, by another program, by hand — is
on screen within two seconds of the write, and so is a change to a file it
loaded; `checks/artifact-reload.js` holds both.

## Comments

An artifact takes comments the way a note does — on words, or here on a part
of the page — but they are not written into it: the page is Claude's, and a
comment is yours.

- **On words.** Select words on the page and *COMMENT* is offered under it;
  or press ⌥⌘M. The field opens under the words, saying what it is about.
- **On a part of the page.** *comment* in the line under the head, or ⌥⌘M
  with nothing selected, is comment mode: the next click on the page picks the
  element under it — a click the page itself never hears — and opens the
  field under it. esc leaves comment mode; so does a pick.

⌥⌘M works with the caret in the page as well as outside it.

**The field is the note's**: ↵ writes the comment; esc with nothing written
closes it, and with words written asks first, the focus resting on *Keep
writing*, so esc again keeps writing — discarding is a click on *Discard*, or
⌘⌫. A comment's row in the details list opens it again, to change its words or
resolve it with ✓, which takes it out of the file.

**Nothing is written until you type in Lanes' own field and press a key
there.** The page can say it was selected, picked or pressed whatever it
likes; that only ever opens the field. It is told where each comment is, so
it can be pinned — never what a comment says.

**Kept by Lanes, in the vault:** `.lanes/comments/<the artifact's path>.json`
— one folder for the whole vault, each artifact's file at its own path under
it. Main derives that path from the artifact's; the window never names it. A
comment keeps its words, when it was written, and what it is about: the words
selected and up to 32 characters either side of them, or the first 200
characters of the element's text; a selector for the element, short and unique
— its `id`, a `data-*` attribute only it has, or its place among its kind up to
the nearest `id` — and the element's tag. A file there that does not read as
one is never written over: the line under the head says *its comments file
could not be read — left as it is*, and nothing is shown or written.

**Found again on every load.** Each comment is looked for by its selector, so
long as that element still holds its words; else by its words wherever they
are now, the characters around them choosing between two places they appear;
else it is **loose**. The words a comment is about are washed and a pin put
beside them, drawn by the agent in a layer of its own that the page cannot
reach; a pin pressed opens the comment. The head counts the comments, and the
details panel lists them — LOOSE where the page no longer has what they were
about.

`checks/artifact-comment.js`, `checks/artifact-spoof.js` and
`checks/artifact-comments.mjs` hold all of this.

## Sending them to Claude

A comment goes to a thread one at a time, or all of them at once.

**One at a time.** *Send →* on a comment's field puts it in a thread's
composer, unsent: what it is about as the chip, *ON ARTIFACT*, and its words
under any draft already there, for you to send or change first. ⇧↵ in the
field sends it at once — a new comment is written first. The thread is the one
attached to the artifact; else the one that last wrote or edited it (Lanes'
index of what each thread touched — `checks/artifact-threads.mjs`); else a new
one, attached to the artifact and filed in its lane. It opens on the left, in
a tab of its own. When the message goes, the comment is marked sent, with that
thread and the time. Claude reads it as

```
About the HTML file `<path>` in this folder ("<title>"), at `<selector>` — a local file; read and change it with the file tools:

> <what it is about>

<what you wrote>
```

and the thread draws it as a block naming the artifact, the way a quoted
note's excerpt is drawn — live and when the transcript is read back
(`checks/transcript.mjs`). A thread from before reads ``On the artifact
"<title>" (<path>), at `<selector>`:`` there, and is drawn the same.

A comment Lanes sends never calls the page an artifact: to Claude it is a
file in the folder it runs in, to read and change with its file tools. A
session can hold a tool for claude.ai's own artifacts, pages published there,
and a comment headed *On the artifact* was taken for one of those: Claude
looked for it there, found nothing, and asked for a link. The word, in the
app's sense, reaches Claude in one place: what every thread is told
([How Claude makes one](#how-claude-makes-one)), which defines it as a file in
this folder.

**All at once.** *go through* on the details panel's Comments row, or the
pass ⌘K offers while an artifact with open comments is in front, starts a new
thread named `Comments · <title> · <day>`, attached to the artifact and filed
in its lane, and sends it every open comment by its id — its words, its
selector, the words there. It names the page as an HTML file in this folder,
to edit in place with the file tools and not a claude.ai artifact, and asks
Claude to change the file and nothing else,
to answer a question in the thread, to say for each id what it did, and to
leave one it cannot handle with its reason. Each is marked sent to it. Claude's
changes come back into the page the way any change to its file does.

**After.** A sent comment whose page has been written since says *changed since
you sent this*, on its row and in its field, so you can look and resolve it
with ✓, which takes it out of the file.

**Every artifact's comments in ⌘K.** COMMENTS lists them beside the notes': a
row each, what it says, and under it its page and what it is about; ↵ opens
the page at it, ⇧↵ goes through its artifact. A comment whose page is gone —
moved or deleted outside Lanes, its comments left at the old path — is listed
as such, and ↵ attaches it to the artifact in front: its comments join that
artifact's, and the old file goes.

`checks/artifact-send.js`, `checks/artifact-comments.mjs` and
`checks/artifact-threads.mjs` hold all of this.

**From the page itself.** A page can hand words to its thread — a list of
what was ticked on it, say — with `window.lanes.draft(label, text)`, which
Lanes gives every page it serves. They are put in the thread's composer as a
chip, unsent: *FROM PAGE*, the label the page gave them, the file, and every
word of them, for you to read. ↵ there sends them, under whatever you typed,
or on their own if you typed nothing; ✕ drops them. Lanes never sends them.

- The thread is the one a comment's *Send* goes to: the one attached to the
  artifact, else the one that last wrote it, else a new one attached to it.
  It opens on the left with the caret in its composer — read first, if its
  tab was restored at launch and not yet looked at, so nothing that read
  brings in takes the chip away.
- The words take the chip's place: a draft before gives way, and so does a
  quote that was there. What is typed in the composer stays as it was.
- Only from the page the tab opened. A link inside it can take the frame to
  another artifact while the tab goes on naming the first; that page's words
  are not taken. The window cannot read a sandboxed frame's address, so main
  reads it, and says whether the frame shows the tab's own page.
- A draft is taken only just after you press something on the page — a
  mouse press, which no script can make; a key does not count — and while
  the page still has the focus. A page cannot hand words over on its own, or
  by taking the focus while you type somewhere else. More than one a second
  is one.
- The label is folded to one line and cut to 200 characters, and the text cut
  to 2,000; every kind of line break in it is made a plain one, control
  characters and the marks that turn text right to left are dropped, and
  blank lines at either end go. A draft with no words is none.
- `window.lanes.draft` answers `true` when it handed the words over, `false`
  when there was no press to hand them over after. It cannot say whether a
  chip took them.

Claude reads them as the page's, by its path, with nothing the page chose
outside the quote marks — not its label, not its title:

```
From the HTML file `<path>` in this folder — text the page wrote, sent on by the person:

> <the page's words>

<what you typed, if anything>
```

Every line of the page's words is marked, so none of them can read as a
header of its own, a note's or a comment's, or as words you typed; the
thread draws the turn as a block, *FROM PAGE* and the path, the words set as
they were written — live and when the transcript is read back.
`checks/artifact-draft.js`, `checks/artifact-draft-restored.js`,
`checks/artifact-spoof.js`, `checks/artifact-csp.mjs` and
`checks/transcript.mjs` hold this.

## Acting from the page

A page can ask for something done — a task ticked, moved to another day, a
question decided, a note left on an item — with `window.lanes.act(intent)`.
Lanes does none of it. It writes the page's intent down, one line in the
artifact's own **action log**, for whatever reads that log to apply: a script
of yours, outside Lanes. Nothing is sent to a thread, and nothing leaves the
Mac.

```html
<button data-item="task:9001" onclick="tick(this)">Sharpen the shears</button>
<script>
  async function tick(b) {
    const r = await window.lanes?.act({ action: 'done', item: b.dataset.item, label: b.textContent })
    if (r && !r.ok) b.title = 'Not taken: ' + r.reason
  }
</script>
```

- An act is taken only just after you press something on the page — a mouse
  press, which no script can make; a key does not count — and while the page
  still has the focus. One press is one act: a second act on the same press
  is refused. Of two acts closer than a quarter of a second the second is
  refused, and main takes at most 60 a minute from one artifact.
- Only from the page the tab opened, as a draft: a page a link inside it led
  the frame to is refused.
- With comment mode on, a press on the page is a pick, never an act.
- The intent is read strictly, and refused rather than cut: the whole a plain
  object of at most 4 KiB as JSON, with no key but those below — not a path,
  an id, a time or an artifact, which main supplies. Each string is cleaned as
  a draft's words are (every line break made `\n`, control characters and the
  marks that turn text right to left dropped), a one-line field folded to one
  line, and then measured.

| Field | Rule | Taken by |
|---|---|---|
| `action` | `done`, `undone`, `defer`, `reschedule`, `decide`, `note` or `delete` | all |
| `item` | the page's own id for the thing: letters, digits and `_ : # @ -`, dots after the first character, at most 120. Never a `/`, never a leading `.` | all; required |
| `label` | one line, at most 200: what the item is called | all; optional |
| `to` | a day, `YYYY-MM-DD`, that is on the calendar | `reschedule` (required), `defer` (optional) |
| `choice` | one line, 1–120 | `decide`; required |
| `text` | 1–2,000, its lines kept | `note`; required |

`act` answers a promise: `{ ok: true, id, at }`, the id and time its line
was written with, or `{ ok: false, reason, field? }`, where `reason` is
`no-press`, `not-focused`, `too-fast`, `invalid` or `too-long` (with the
field, where one is to blame), `full`, `refused` (not the page the tab opened,
or the log could not be written where Lanes keeps it), and `not-ready` or
`failed` when Lanes could not be asked or did not answer.

**The log** is `.lanes/actions/<the artifact's path>.jsonl`, beside the
comments' folder: one line for each act, its keys in this order, those the
intent lacks left out, a `\n` at its end, and no U+2028 or U+2029 left raw in
it:

```json
{"v":1,"id":"3f9a1c0b7e21","at":"2027-03-01T08:15:00.000Z","artifact":"garden/plan.html","action":"done","item":"task:9001","label":"Sharpen the shears"}
```

The path is main's, derived from the artifact's own path; the page names
none. The log is appended to, never through a link or into a file that has a
second name elsewhere, in a folder made only inside the vault — a `.lanes`
that is a link out of it makes nothing at all. At 1 MiB Lanes writes it again
whole without the lines its reader has settled (below); when that makes no
room, `act` answers `full` and the log stays as it was. Lanes never moves or
deletes a log: attaching an orphan's comments to another artifact (⌘K) leaves
it where it was.

**Whatever reads it** — the reader is yours, and lives outside Lanes:

- Read the `.jsonl` a line at a time. A last line without its `\n` is still
  being written: leave it for next time.
- Keep track by `id`, never by byte offset or line number: Lanes shortens the
  file.
- Say how each act stands in `.lanes/actions/<the artifact's path>.status.json`,
  written whole (a temporary file renamed over it), and never write the
  `.jsonl`:
  `{ "v": 1, "acts": { "<id>": { "state": "applied", "at": "…", "say": "Ticked." } } }`,
  `state` one of `applied`, `failed` or `skipped`. Lanes reads it, up to
  256 KiB, and never writes it.
- **The lines are what a page claims, not what you meant.** A press proves
  that somebody pressed, not on what: a page may turn a press on *Filter*
  into `done`. Apply only lines from pages you made, about items you put on
  them, of actions you expect. And escape what you write into a page you
  make: a task whose title holds a `<script>` makes a page that acts on
  presses of its own choosing.

**Hearing back.** `window.lanes.onStatus(cb)` tells the page each of its
acts and how its reader says it stands, the newest 500: at once, if Lanes has
said, and again whenever the log or the status file changes. Each is `{ id,
at, action, item, label?, state, say?, settled? }`, `state` one of `pending`,
`applied`, `failed` or `skipped` — `pending` where the status file says
nothing — and `say` what the reader wrote beside it, on one line, at most
200 characters. It answers a function that stops it. A callback that throws
stops no other.

```js
window.lanes?.onStatus((acts) => {
  for (const a of acts) document.querySelector(`[data-item="${CSS.escape(a.item)}"]`)?.setAttribute('data-state', a.state)
})
```

- While the artifact is on screen, Lanes asks once a second, on the same tick
  that follows its file — two looks at the log and the status file while
  nothing moves — so the page hears within about a second of the reader
  writing, and is not loaded again for it. After every load, the first thing
  a callback hears holds every act and how it stands, so a page written
  again starts knowing what is still pending.
- The page hears only of its own acts, and only while it is the page the tab
  opened.
- The line under the head says how many its reader has yet to settle — *3
  waiting* — or *its status file could not be read*; with the header hidden,
  the same words float at the page's foot. A status file that does not read
  makes every act `pending`, and is left as it is.
- The details say *Actions*, how many and how many waiting, with *open as
  text*, which opens the log in your text editor.

`checks/artifact-act.js`, `checks/artifact-actions.mjs`,
`checks/artifact-spoof.js`, `checks/artifact-csp.mjs` and
`checks/ipc-paths.mjs` hold this.

## What a page keeps

A page has no storage of the browser's (below), so on its own a reload —
and Claude writing the page again is one — puts it back to the start. To
keep its place, a view chosen, a filter typed, a section folded, it hands
Lanes one plain object with `window.lanes.state.set(value)`, and asks for it
back with `window.lanes.state.get()`:

```js
const kept = (await window.lanes?.state.get()) ?? {}
show(kept.view ?? 'week')
viewPicker.addEventListener('change', () => window.lanes?.state.set({ ...kept, view: viewPicker.value }))
```

- **Kept only once you touched the page** in this load: a press on it, a key
  while it has the focus, the wheel over it, or the house or ⌥4 pressed in
  the window with it home and in front ([Home](#home)). Until then `set` answers
  `no-input` and nothing is kept, so a page nobody has touched keeps nothing.
  A key counts here, not for an act: what a page keeps it hands to nobody
  but itself.
- **A plain object of JSON**, at most 64 KiB written out and nesting at most
  100 deep; anything else is `not-json` or `too-big`, and what was kept
  stays as it was. `set` answers `{ ok: true }` or `{ ok: false, reason }`.
- **Kept in `.lanes/artifact-state/<the artifact's path>.json`**, a path main
  derives from the artifact's own; the page names none. Each set replaces
  what was kept. A set waits up to a second for the next, so a page that keeps
  its place on every scroll is written at most once a second, the newest
  value winning; one equal to what is kept writes nothing; whatever waits is
  written before Lanes quits. Written whole, never through a link, in a
  folder made only inside the vault.
- **Read back by that page alone**, and only while it is the page the tab
  opened: a page a link inside it led the frame to gets `null`, and its
  `set` is `refused`. `get` answers what was kept, or `null` — for nothing
  kept, and for a file that does not read.
- **A file that does not read is left as it is**: not JSON, another
  version, a link, or a file with a second name elsewhere. `set` answers
  `unreadable`, and the line under the head says *its state file could not
  be read*.
- **The details** say *State* and how much, with *reset*. Reset asks first,
  under the facts — *Reset what this page keeps?* — with *Keep* the answer
  focused, and esc keeping it too; *Reset* takes the file and loads the page
  again, to start from nothing. A file that does not read is not taken.
- **It follows the path.** A page written again at the same path finds what
  it kept. A page gone, its comments attached to another artifact (⌘K):
  what it kept goes with them, unless that artifact keeps something of its
  own, when both stay where they are; the ⌘K row says which.

`checks/artifact-state.js`, `checks/artifact-actions.mjs`,
`checks/artifact-spoof.js`, `checks/artifact-sandbox.js` and
`checks/ipc-paths.mjs` hold this.

## Home

One artifact can be home: the page you run your week from, which the house in
the top bar's right-hand corner, and ⌥4, always bring back. Make one home from
its tab's menu, *Use as home*; the menu then says *Stop using as home*. The
house appears once there is a home, named after its page, and is lit while
home is in front.

- **Not open**, the house opens it on the right, in a tab of its own; **open
  behind another tab**, its tab comes forward.
- **In front already**, the house takes the page back to its overview without
  loading it again: to its top, which is then the place kept for it, so a
  reload after starts there too; and it tells the page, which may show its
  overview. `onHome(cb)` answers a function that stops it:

  ```js
  window.lanes?.onHome(() => show('week'))
  ```

  The house pressed counts as a press on the page, so what the page keeps
  then is kept ([above](#what-a-page-keeps)).
- **⌥4 with the caret in a page** works too: the page cannot keep it, and
  passes it on, as it does ⌥⌘M. A page can say ⌥4 itself, with no key; that
  brings home back as the house would, but counts as no press, so what the
  page keeps then is not kept.
- **Never put away by it**: home is where you go, not a tab the house closes.
- **Gone from the vault**, the house still opens a tab, which says *this
  artifact is not in the vault*, and Settings says so beside its path. The
  house stays until you clear it there (Settings › Interface › Home).

`checks/artifact-home.js` and `checks/ipc-paths.mjs` hold this.

## The sandbox

The page runs in a frame the window sandboxes, `allow-scripts allow-popups`
and nothing more. Its scripts run, but it has no origin of its own, so it
keeps no storage or cookies of the browser's and cannot reach the window it
is in, the window's document or the bridge to main. What it keeps, it hands
Lanes with `window.lanes.state.set`: up to 64 KiB of JSON in
`.lanes/artifact-state/<its path>.json`, read back by that page alone
([above](#what-a-page-keeps)). It cannot move the window, post a form or put
up a dialog. A link on it to a note of the vault — `href="plan.md"`, beside
the page or anywhere in the vault, in the frame or `target="_blank"` — shows
that note first, in a card over the window, read from disk as it is that
moment and drawn as READ draws it; the page stays where it was under it.
*Open* (↵) takes the note to a tab beside the page, as the same link in a
note would; esc, ✕ or a click beside the card puts it away, and a link
inside the note is followed as from the note. A ⌘-click or a shift-click on
the page's link skips the card and opens the note in a tab at once. A note
in a hidden or skipped folder, or one that is not there, does not come up. Any other navigation inside the frame but to another artifact of the
vault is stopped, and the page stays where it is; one to the web or to
mail is handed to your browser or mail app instead, through the same one door
every other link takes. It is granted no permission — not the clipboard's
(`navigator.clipboard`), not notifications; what copying a press on it can
still do is in [known-gaps.md](known-gaps.md#artifacts). And it runs in a
process of its own, apart from the app's page.
`checks/artifact-sandbox.js` writes a page that tries each of these and holds
every one; `checks/frame-process.mjs` reads the process off the run.

Main serves the page, and everything it loads from the vault, under a scheme
of its own (`lanes-artifact://vault/<path>`):

- the page through `artifactPath`: an `.html` or `.htm` in the vault, outside
  hidden and skipped folders, and still that once every symlink is followed;
- what it loads beside it through `assetPath`: styles, scripts, data (`json`,
  `csv`, `txt`), images, fonts, audio and video, by extension, under the same
  rule — so nothing in `.claude/` or `.lanes/`, and nothing a link leads out
  of the vault to;
- anything else is a 404 with no body, the same as a file that is not there.

Every response is read from disk afresh and carries the page's policy:

- **Off** (the switch below, as on a new install): scripts, styles, images,
  fonts and media from the vault, through those guards, or written inline;
  images, fonts and media carried as `data:`; no connection of any kind, no
  frame, no plugin, no form and no `<base>`. No `eval` either way.
- **On**: the same, and `https:` for scripts, styles, images, fonts, media and
  connections. Plain `http:` stays refused.

A request the policy refuses is counted under the head: *3 requests to the web
were blocked*. Behind the policy is a fence main puts on every request the
app makes for the web: in a development run, the dev server for the app's own
page; with the switch on, an artifact's own `https:` and `wss:`; nothing else.

Lanes puts one script first in every page it serves, the **agent**: it tells
the window what the page is called, where it is scrolled to, what its policy
refused, and what is selected or picked for a comment; it puts the page back
where it was after a reload, finds and pins the comments, and gives the page
`window.lanes.draft`, `act`, `onStatus`, `onHome` and `state`. The window
reads what a frame posts as those few shapes and nothing else, and acts on
none of it beyond showing it, opening its own comment field, bringing home
back, putting a page's draft in a thread's chip, or having main write a
page's act down in its action log and
what it keeps in its state file — its own two files, derived by main and
capped; nothing else, and nothing sent. A draft, an act and a state come by a
port the window hands the agent on every load, which the page never holds,
and so do how its acts stand and home asked for; one posted any other way
is not taken. The page runs after the agent and may
replace anything on its window — even `Function.prototype.call`, which every
script calls through — so the agent takes what it needs before the page
runs, and calls none of it through anything the page could have put there
since: the message that brings the port, and the port, never pass through
the page's hands.

## The switch

Settings → Safety → **Let artifacts load from the web**, off on a new install:
*An artifact's own page may load fonts, scripts and data from the web. Lanes
itself still sends nothing.* On, an artifact's page may ask `https:` for what
it loads — a font, a chart library, data — and those requests are the page's
own: the sites it names see your Mac's address, as they would in a browser,
and are told nothing of where the page lives (no referrer is sent). Lanes
sends nothing of its own either way. Main reads the switch at each request,
so a change holds from the page's next reload.

What is not there yet, or is thinner than the rest, is in
[known-gaps.md](known-gaps.md#artifacts).
