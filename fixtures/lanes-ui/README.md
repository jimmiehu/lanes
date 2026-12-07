# Lanes UI

One design system for the planning pages Lanes threads write: sorting an inbox, reviewing a week, mapping hypotheses, and whatever comes next. Quiet paper and two inks: Claude proposes in rose, you decide in indigo, and where you agree they print violet. Everything else is ink on paper, with plenty of room, so the eye goes from where you are, to one sentence, to the few numbers that matter, to the work.

Open `ui/system.html` in Lanes to see every token and element live.

## How one change reaches every page

```
tokens      ui/lanes-ui.css, top      colour, type, space, grid, motion
fonts       ui/fonts/                 the display face (Unbounded)
elements    ui/lanes-ui.css           masthead, rows, slots, meters, plot …
kinds       ui/lanes-ui.js            sort, review, map, system
pages       anywhere in the vault     link the two files, hold only data
```

Every page links the same two files by their vault path:

```html
<link rel="stylesheet" href="/ui/lanes-ui.css">
<script src="/ui/lanes-ui.js"></script>
```

Lanes serves a page and the files it loads from the vault, and reloads an open page within about two seconds when any of those files changes (the Lanes docs call this "following the file"). So:

- change a token at the top of `lanes-ui.css` and every page changes, open ones included;
- change how a kind lays out in `lanes-ui.js` and every page of that kind follows;
- a page keeps your decisions through those reloads, in `window.lanes.state` (in a plain browser, in `localStorage`).

The folder must be called `ui/` and sit at the vault root, because pages link `/ui/…`. Copy all of it, `fonts/` included: the stylesheet loads the display face from there. Lanes does not serve hidden folders, so it cannot live under `.lanes/`.

## Writing a page (the brief for Lanes threads)

1. **Use a kind when one fits.** Copy `ui/templates/sort.html`, `review.html` or `map.html`, put it where the page belongs (for example `daily/sort-2026-11-16.html`), and replace the JSON inside `<script type="application/json" id="ln-data">`. Change nothing else.
2. **Link, never copy.** Every page links `/ui/lanes-ui.css` and `/ui/lanes-ui.js`. Never paste their contents into a page, and never add a `<style>` that sets colours or fonts. **If something is missing from the system, add it to the system as a reusable element** (a standing rule): style it with tokens in `lanes-ui.css`, give it a builder in `LN.ui`, show it on `system.html`, list it under Elements below, add a line under Versions, and tell the person what was added. Never style around a gap inside one page.
3. **Two voices, nothing else in those colours.** Rose (`--ln-claude`) is only ever Claude's proposal or reading. Indigo (`--ln-you`) is only ever the person's decision. Violet is agreement. State uses the signals (`--ln-ok`, `--ln-warn`, `--ln-late`).
4. **Claude proposes, the person decides.** Every item carries Claude's suggestion (`sug` or `rec`) and a one-line reason (`why`). Nothing counts as decided until the person takes it or changes it.
5. **Write the reasons plainly.** One short sentence each, concrete: "Due today. The draft is ready." Not "This seems important."
6. **Say what to do with the result.** `back.ask` is the last line of what the page hands back, for example "Please move the notes to match."
7. **Keep it quiet.** One sentence on top, at most four numbers, then the work. Leave out anything the person will not act on.
8. **No kind fits?** Dashboards and other custom pages still link both files. Register a kind in the page (`LN.kinds.<name> = { fresh, render, back }`) before the page loads, build it from the elements below with `LN.ui`, keep the anatomy (masthead, title, living sentence, legend, readouts, work surface, hand-back bar), and use only `var(--ln-…)` tokens. Then suggest adding it as a kind.
9. **Let the system move.** Never add your own animations. On a custom page, give each item a stable `data-k` and call `LN.commit(message, keys)` after a change, so the ink lands where it changed; give readouts a `data-rk` so they roll. See Motion below.

### Kind `sort`: file a list into buckets

```json
{
  "kind": "sort", "title": "Sort", "name": "Sort the inbox",
  "date": "Mon 16 Nov", "source": "inbox/", "free": 120,
  "buckets": [{ "k": "today", "label": "Today" }, { "k": "week", "label": "This week" },
              { "k": "later", "label": "Later" }, { "k": "drop", "label": "Let go" }],
  "items": [{ "id": "t1", "t": "Pay the allotment fee", "p": "Garden",
              "est": 10, "due": "today", "sug": "today", "why": "Due today. The form is filled in." }],
  "back": { "label": "Inbox sort", "ask": "Please move the notes to match." }
}
```

`name` is the big title on the page; `title` is a short fallback. `free` is the minutes free in the first bucket; leave it out to drop the load track. `buckets` is optional (these four are the default). `due` is `late`, `today`, or a short day or time.

### Kind `review`: look back, then decide what changes

```json
{
  "kind": "review", "title": "Review", "name": "Week review",
  "range": "9–15 Nov", "label": "Week 2 of the season",
  "promises": [{ "t": "Seed order sent", "p": "Garden", "st": "done", "note": "Out on Monday, confirmed Tuesday." }],
  "hours": [{ "p": "Book", "plan": 10, "act": 14.5 }],
  "days": [{ "d": "Mon", "focus": 4.5, "meet": 1.5, "ship": "Seed order" }],
  "noticed": [{ "t": "Everything that shipped, shipped on a day with under two hours of meetings.", "src": "daily notes" }],
  "decisions": [{ "id": "d1", "q": "How much book next week?", "rec": "a", "why": "Evenings off kept Wednesday clean.",
                  "opts": [{ "k": "a", "t": "Cap at 10 h, evenings off" }, { "k": "b", "t": "Keep the pace, 14 h" }] }],
  "linePh": "Finish what’s half-done.",
  "back": { "label": "Week review", "ask": "Please plan next week around this." }
}
```

`st` is `done`, `part` or `slip`. Hours are in hours (halves show as ½).

### Kind `map`: place beliefs by how sure you are and how much they matter

```json
{
  "kind": "map", "title": "Beliefs", "name": "Hypotheses",
  "project": "The cookbook", "goal": "200 copies sold at the spring market", "goalShort": "200 copies",
  "items": [{ "id": "H2", "k": "Local", "t": "Recipes from this garden are a reason to buy, not a nice-to-have.",
              "area": "Market", "conf": 58, "ev": 24, "impact": 80, "status": "Untested", "sug": "test",
              "pro": ["Three readers named the garden first"], "con": ["No one asked about the plots"],
              "test": { "t": "Two covers, one market day each", "cost": "2 h", "by": "Sat 28 Nov" } }],
  "back": { "label": "Hypotheses", "ask": "Please set up the tests and update the hypotheses note." }
}
```

`conf` is the person's confidence, `ev` how far the evidence supports it, `impact` how much it matters, all 0 to 100. `sug` is `bet`, `test` or `park`.

## Tokens

| Group | Tokens |
|---|---|
| Paper and ink | `--ln-paper` `--ln-surface` `--ln-sunk` `--ln-ink` `--ln-ink-2` `--ln-mute` `--ln-line` `--ln-line-2` `--ln-grain` |
| Two voices | `--ln-claude` `--ln-you` `--ln-both` `--ln-claude-wash` `--ln-you-wash` `--ln-on-you` `--ln-blend` |
| Signals | `--ln-ok` `--ln-warn` `--ln-late` |
| Type | `--ln-display` (Unbounded, shipped in `ui/fonts/`) `--ln-text` (SF Pro) `--ln-mono` (SF Mono, keycaps only) · `--ln-display-w` 600 · `--ln-title-w` 700 · `--ln-display-track` · `--ln-display-vars` · `--ln-title-scale` .82 (Unbounded is wide) |
| Type scale | `--ln-fs-label` 13 · `--ln-fs-small` 14 · `--ln-fs-body` 16 · `--ln-fs-lead` 22 · `--ln-fs-head` 20 · `--ln-fs-stat` 44 · `--ln-fs-title` 56 |
| Space | `--ln-1` … `--ln-9`: 4 8 12 16 24 32 48 64 96 |
| Grid | `--ln-cols` 12 · `--ln-gutter` 24 · `--ln-margin` 48 · `--ln-max` 1128 |
| Shape | `--ln-r` 6 (buttons, options, tags) · `--ln-r-2` 12 (panels, plot) · `--ln-hair` 1 · `--ln-rule` 1 |
| Motion | `--ln-fast` 120 ms · `--ln-move` 280 ms · `--ln-slow` 520 ms · `--ln-ease` · `--ln-land` · `--ln-arrive` 560 ms · `--ln-beat` 70 ms · `--ln-cascade` 45 ms |

Light and dark follow Lanes. Every colour has both values; `data-theme="light"` or `"dark"` on any element forces one. The colour switch in every masthead sets `data-theme` on the page (Auto removes it). The choice is kept with the page's state and, where a page has it, in `localStorage` under `lanes-ui:theme`.

## Grid

12 columns in a window (72 px columns, 24 px gutters, 48 px margins, 1128 px at most), 6 in the Lanes pane (481 to 760 px, 32 px margins), 4 on a phone (20 px margins). Blocks sit 64 px apart in a window, 48 in the pane, 32 on a phone; space separates, lines only sit between rows of a list. Write spans for 12 columns with `ln-c-2` … `ln-c-9` and `ln-c-12` inside `ln-grid`; they fold by themselves. `ln-wide` hides something below 760 px. Add `ln-show-grid` to the page to see the columns.

## Elements

- **Frame:** `ln-head` (masthead, title, sentence, legend in that order), `ln-mast` masthead (carries the colour switch `ln-theme` at its right end), `ln-title` title, `ln-lead` living sentence with `ln-v` values (`bad` turns red, `go` links to an item), `ln-legend`, `ln-sec` section, `ln-panel`, `ln-back` hand-back bar, `ln-toast`.
- **Marks:** `ln-dot` (`cl`, `you`), `ln-pair`, `ln-led` (`ok`, `warn`, `late`, `live`), `ln-tag`, `ln-kbd`.
- **Controls:** `ln-slots` and `ln-slot`, `ln-opts` and `ln-opt`, `ln-picks` and `ln-pick` (short choices side by side, each a visible button: `ui.picks({ opts: [{ k, t }], cl, you, onPick, label })`), `ln-btn` (`ghost`, `quiet`), `ln-line` (one line), `ln-text` (several lines, grows as you write), `ln-range`, `ln-theme` (Auto, Light, Dark).
- **Links:** any `a` inside a page is ink with a quiet underline, never a voice colour.
- **Readouts:** `ln-stat`, `ln-ratio`, `ln-load` (one track with a limit), `ln-meter`, `ln-gauge`, `ln-bar`, `ln-plot` with `ln-pt` and `ln-ev`.
- **Lists:** `ln-rows`, `ln-rowh`, `ln-row` (`pro` proposed, `dec` decided, `off` differs from Claude, `is-sel`), `ln-kv`, `ln-facts` (full sentences on a quiet card, with a head in the display face, a rose point per fact and each source as a soft tag, one column at every width: `ui.facts({ label, items: [text or { t, s, href }], cls })`. Pass `cls: 'you'` when the sentences are the person's own words, so the points print indigo. Inside a panel the card drops its frame. Use it for any plain list of sentences instead of styling a list in the page).

Each has a builder in `LN.ui` (for example `LN.ui.head({ mast, title, lead, legend })` or `LN.ui.slots({ opts, cl, you, onPick })`), so a custom page gets the same markup as the kinds.

## Motion

Six small moments, each keyed to what just changed. Nothing loops, and with Reduce motion on in macOS all of it is off.

- **Arrive.** When a page opens, its blocks rise in a beat apart (`--ln-beat`), meters light up, bars grow, the two dots of the mark meet.
- **Land.** Where the person's ink lands, it stamps on with a soft ring; where they agree with Claude it slides onto the rose and the ring prints violet. `LN.commit(message, keys)` names the `data-k` nodes where it landed.
- **Cascade.** When several land at once (Take the rest), pass the keys in order and they land one after the next (`--ln-cascade`).
- **Roll.** A `data-rk` readout whose text changed rises in when it grew and drops in when it shrank; values in the living sentence get a quick ink sweep. A `data-tw` track segment slides from its old size.
- **Glide.** `data-k` nodes glide to their new place; a selection that moved draws its indigo edge in.
- **Sent.** The hand-back button turns violet for a moment and says Sent or Copied.

The timings are tokens; the moments live in the motion layer of `lanes-ui.css` (`.ln-arrive`, `.ln-just`, `.ln-rolled`, `.ln-fresh`, `.ln-sent`). `LN.mount(root, data, { still: true })` draws without the arrival; `LN.replay()` plays it again.

## Keys, the same on every page

J and K pick, 1 to 4 file or choose, Return agrees with Claude, Shift+A takes the rest, Z undoes. On a map the arrow keys move the selected belief, Shift for bigger steps.

## Changing the system

- **The typeface:** put the new `.woff2` in `ui/fonts/`, point the `@font-face` at the top of `ui/lanes-ui.css` at it, and set `--ln-display` and the weight, tracking and title-scale tokens beside it.
- **The motion:** change the timing tokens (slower, faster, no cascade with `--ln-cascade: 0ms`), or the moments in the motion layer.
- **A colour, size or spacing:** edit the token at the top of `ui/lanes-ui.css`. Every page follows on its next load; open ones reload by themselves.
- **An element or a kind:** edit the sources and rebuild (`python3 -I build.py`), then replace the two files in `ui/`. The sources are not in the vault. A Lanes thread that has to add an element therefore appends a marked block at the end of `ui/lanes-ui.css` and `ui/lanes-ui.js`, raises `VERSION` and notes it below, so the change can be carried into the sources later.
- Keep class names and data fields stable. Add new ones, and mark old ones as deprecated here before removing them, so older pages keep working.
- Raise `VERSION` in `src/js/00-core.js` for any change a page could notice, and note it below.

## Versions

- **1.7** (18 Nov 2026): facts sit on a quiet card. The card has a soft surface, a hairline frame and the panel radius. Its head is set in the display face over a hairline, each fact gets a small rose point with hairlines between facts, and sources are soft tags. `cls: 'you'` turns the points indigo for the person's own words. Inside a panel the card drops its frame, and with an empty list the head turns back into a quiet label. Every page with facts follows. The 1.4 to 1.6 additions are now in the sources as well.
- **1.6** (17 Nov 2026): the control `ln-picks` with `ui.picks({ opts, cl, you, onPick, label })`, for rows that each need the same few short choices as visible buttons (Ask now, Later, Drop). Claude's suggestion has a dashed rose edge and a rose dot, the person's choice an indigo edge and fill, violet where they agree, every button at least 40 px tall. Shown on `system.html` under Controls.
- **1.5** (16 Nov 2026): the list element `ln-facts` with `ui.facts({ label, items })`, for evidence, costs and counter-evidence that must stay readable in the Lanes pane (`ln-kv` keeps two columns there).
- **1.4** (16 Nov 2026): the colour switch `ln-theme` (Auto, Light, Dark) in every masthead, `ui.theme()` and `LN.setTheme(t)`. The text field `ln-text` with `ui.text({ value, ph, label, rows, oninput })`. A link style for `a` on every page. A hand-back longer than 2,000 characters (the Lanes limit for a draft) is cut with a note that points to the page's saved state in `.lanes/artifact-state/<page>.json`, so keep `back` text short and list only what the person decided. Standing rule: a missing element is added to the system, never styled inside one page.
- **1.3** (16 Nov 2026): Unbounded (SIL Open Font License) is the display face, at 700 for titles and 600 for heads and numerals, titles scaled to .82 because it runs wide. Motion: arrive, land, cascade, roll, glide and sent, timed by the new `--ln-arrive`, `--ln-beat` and `--ln-cascade` tokens and off with Reduce motion. New: `LN.commit(message, keys)`, `LN.replay()`, `data-rk`, `data-tw`, `ui.panel({ k })`, `ui.gauge(…, rk)`, `still` on mount.
- **1.2** (16 Nov 2026): a bolder display face. Bricolage Grotesque (SIL Open Font License) replaces Futura for titles, heads and numerals, shipped in `ui/fonts/`. Weight, tracking and variable-font settings for the display face are tokens now.
- **1.1** (16 Nov 2026): quieter. No dot grid, no rules between blocks, more space; titles in sentence case and ink; labels in the text face instead of mono caps; flat buttons; leads with values in ink and only trouble in red; at most three key hints. New: `ln-head`, `ln-load`, `--ln-r-2`. Unused now: `--ln-plate`, `--ln-pulse`, the `no` numbers on sections (still accepted, not shown).
- **1.0** (16 Nov 2026): first version, from the Instrument and Overprint takes, calmer colours, light and dark.
