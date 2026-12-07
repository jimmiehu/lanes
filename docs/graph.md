# The graph

What the graph draws, how it is opened, how you move round it, what a click
on a note does, and what the panel beside it tells you. Back to the
[README](../README.md).

The **graph** is the vault as a picture: every note a point, every `[[link]]`
between two notes a line, and the lanes the ground the notes stand on. It opens
on the right, where notes open, in a tab of its own, and the thread on the left
stays where it was. Beside the picture a panel says what it shows: the vault's
shape, its keystones and islands, and, for the note you pick, its links each
way, the notes it shares neighbours with and the shortest way to any other.

## Opening it

- **⌥5**, or the chip in the top bar beside the one for two panes: three dots,
  each linked to the other two. Pressed again, either puts the graph away —
  the same errand ⌥1 and ⌥2 run for the rail and the second pane. (It was ⌥3,
  which now gives an artifact the whole window.) Put away is
  closed, which costs nothing: where every note stood is kept for the session,
  and the graph comes back as it was. A pinned graph is not closed by them;
  the tab beside it comes forward instead.
- **⌘K.** Type `graph` — or `map`, or `links` — and there is one row for it,
  badged GRAPH. It is never in the list with nothing typed, where it would be
  one more row between you and what you came for.
- **Opened from a note** — a note in front on the right — the graph picks that
  note: ringed, its neighbours named round it, the panel about it. Where you
  were is where the picture starts.

There is one graph: asked for again while it has a tab, its tab comes forward.
Its head says GRAPH, and its meta line, `27 notes · 57 links`, opens the
details — Notes, Links, Islands, Loose, Keystones, and the Ground it is cut by
— with MOST LINKED under them: the five notes with the most links, each row
opening its note as a link does. The tab can be pinned and closed, and ⇧⌘T
opens it again. For the whole window, put the thread pane away from the
graph's side, with ⌘\ or ⌥2.

## What it draws

**A line is a `[[link]]` from one note to another** — the links the note
index reads, the same map a note's details read LINKED FROM and its Backlinks
count from, so the graph and the details cannot disagree. A link to a note that
is not there is not a line, nor is a note's link to itself, and two notes that
link to each other are one line: the head counts lines, not links written. A
markdown link to a note, `[beds](projects/garden/beds.md)`, is followed when
you click it, but it is not counted here or in LINKED FROM (see [Known
gaps](known-gaps.md#the-graph)). Lines are drawn fainter the more of them there
are, so six hundred notes read as a shape rather than a tangle.

**A note is a dot**, bigger the more links it has — by the square root, so a
note with forty links is not a planet. A note open in a tab on the right is
drawn in full ink, the rest in a quieter grey. No two dots overlap, however
many notes there are: each keeps a little room of its own. Zoomed out on a
big, much-linked vault, the notes stand as evenly in the crowded middle as at
the edge, never strung bead against bead on circles: a note's push on the
others fades out smoothly with distance, and reaches further the bigger the
vault.

**Loose notes go on a shelf.** A note with no link in or out — nothing to
place it by — is not left to drift round the edge. Loose notes are set out in
rows under the graph, hollow, in the ground's order and then by title, headed
`LOOSE NOTES · 12`. *loose notes* in the panel's SHOW takes the shelf away.

**Names never overlap.** Each name tries under its note, then to its right, its
left and over it, and takes the first place that is free; a name with nowhere
to go is left out rather than drawn over another. Which notes are named goes
by rank: the note picked, find's current match, the notes on a way, the
keystones, the picked note's neighbours, the notes open in a tab — and, as you
zoom in, every note big enough to carry one; in a small vault, every note. A
name that was showing keeps its place over an equal newcomer, so a zoom does
not make the names shimmer, and every name fades in and out rather than
popping.

**The ground.** With lanes set, each lane's notes stand together on a pale
ground of their own, named as the rail names it, in capitals; the lanes go
round a ring in the rail's order, and the notes no lane holds stand in the
middle. The line under the head offers the other ways to cut it, and the cut
in force is underlined; pressed again, it takes the ground away:

| | |
|---|---|
| **lanes** | Each lane's notes on its own ground — the default, offered when there are lanes |
| **folders** | The vault's top-level folders instead; a note at the vault's root stands on none |
| **clusters** | The groups the links themselves draw: notes that link more among themselves than to the rest stand together, each group named after its most linked note. Groups of fewer than three notes stand on none |
| **fit** | The whole graph in view — as a double-click on the ground does |
| **panel** | The panel beside the picture, in or out |

How it is cut, what is shown and whether the panel is out are kept in the
state file as `graphView`, so the graph opens the way it was left.

**It follows the vault.** A link written, a note made, renamed or trashed — by
you, by Claude, by another program — is in the graph a moment after the vault's
sweep sees it — the sweep looks every thirty seconds, and when a turn ends.
Everything else stays where it stood: a note added starts beside the note it
links to and the picture settles round it, a lane that gains a note keeps its
place on the ring, and the note under the pointer stays lit. A read of the
vault that finds nothing new changes nothing at all. `checks/graph.mjs` holds
that, with the rules above for what a line is and where the ground goes.

## Keystones and islands

Two things the picture alone does not say: which notes the rest hang on, and
which notes are cut off from the rest.

**A keystone is a note many ways run through.** Take every pair of notes the
links join and the shortest way between them: a keystone is on at least one in
twenty of those ways. Take one away and notes that reached each other through
it no longer do, or only the long way round. Only the few that stand out are
called keystones — about a third of the square root of the linked notes, at
least three and at most twelve — so in a vault of three hundred linked notes
there are six at most, and a vault with no note in the middle of things has
none. A keystone is drawn in **teal**, with a thin ring of it round the dot,
and named before any note but the one picked, find's current match and the
notes on a way. The panel lists them, most ways first, with the share of the
ways each is on and, where it is so, how many notes it **holds**: the notes
that would be cut off from the rest if it went.

**An island is a set of notes that link only to each other** — two or more
notes, linked among themselves, with no link to the biggest such set, the
**mainland**. Each island is drawn round with a dashed line and labelled
`ISLAND · 3`; the panel lists them by size, named after their most linked note,
and a click on one picks that note and fits the island in view. A loose note is not an island: it is on the
shelf.

Teal is the one colour the graph adds, and it says one thing (see
[Settings](settings.md#the-palette-is-achromatic-and-where-it-is-not)).
Everything else in the picture — the note picked, a way, the lit neighbours —
is ink, weight and presence. *keystones* and *islands* in the panel's SHOW
draw them like any note.

## The panel

Out by default, on the picture's right; *panel* in the line under the head
puts it away. With nothing picked it is about the vault:

- **THE VAULT** — Notes; Links; Mainland, the notes in the biggest linked set;
  Islands; Loose; and Per note, how many links a linked note has on average.
- **KEYSTONES** and **ISLANDS**, as above. A row picks its note.
- **BETWEEN LANES** (or folders, or clusters) — how many links cross between
  each two grounds, most first. Over a row, the lines between those two grounds
  light up and the rest steps back.

With a note picked it is about the note:

- **NOTE** — its title and path, *open* (↵) and *new tab* (⌘↵).
- Its facts: **Links to**, **Linked from**, **Both ways**, **Two steps** (the
  notes two links away, and no nearer), its **Lane** and the other lanes it
  **Reaches**, and its **Role**: a keystone and the share of the ways it is
  on, on an island and how big, holding notes on, on the mainland, or loose.
- **FOCUS** — *all*, *1 step*, *2*, *3*: only the notes this near the picked
  note stand out, and the view glides to fit them.
- **THE WAY** — after a ⇧-click: the shortest way from the picked note to the
  other, note by note, each step a link. It is drawn in ink on the picture.
- **LINKS** — every note it links with, ⇄ both ways, → it links to, ← links to
  it, in that order, the more linked first in each.
- **SHARES NEIGHBOURS** — up to five notes it has no link with but two or more
  neighbours in common: the links you might not have written yet.

Over a row, its note lights up on the picture; a click picks it.

**SHOW**, at the foot in both, says what stands out:

| | |
|---|---|
| **lanes** (or folders, clusters) | One switch per ground: off, that ground's notes step back |
| **edited** | *any*, *week*, *month*, *quarter*: only the notes written in that time stand out |
| **draw** | *loose notes* — the shelf; *threads* — each thread drawn as a ring beside the notes it worked on, the ones its details list as NOTES IN CONTEXT, by a dashed line, in its lane. A click on a thread opens it on the left, where threads go, and the graph stays |
| **mark** | *keystones* in teal, *islands* drawn round |

A note a filter steps back is still drawn, faint, so the shape stays; it is
not named, the pointer passes over it, and *fit* fits the notes that stand
out. The picked note never steps back.

## Moving round it

- **Two fingers** move the graph; a **pinch**, or ⌘ with the wheel, zooms
  where the pointer is.
- **Over a note**, the line under the head says its path, how many links it
  has and, for a keystone or an island's note, so; the note, its neighbours
  and the lines between them light up while the rest steps back, and its name
  is laid over the picture on a label of its own. It all eases in and out. The
  light comes on as the pointer settles on a note, stays while the pointer is
  within a few pixels of it, and waits a moment before moving to the next or
  going out — so sweeping across a crowd does not flicker. The other names stay as they were: the pointer adds the lit note's
  neighbours' names where there is room, and takes none away.
- **Drag a note** and its neighbours follow it on their links; let go and the
  picture settles.
- **⌘F** finds notes by name on ⌘K's rule — the phrase, else every word
  somewhere, diacritics folded, so `krakow` finds Kraków — washing each match
  in find's amber and moving to the current one, which it picks; ↵ and ⇧↵ step
  through them, the more linked first among equals.
- **Right-click** a note for the menu a note has anywhere else.

## A click picks; a double-click opens

| | |
|---|---|
| **click** a note | Picks it: ringed, its neighbours and their lines lit, the panel about it. A click on the ground lets go |
| **⇧-click** another | The shortest way from the picked note to it, drawn and listed in THE WAY |
| **double-click** or **↵** | Opens the picked note in place, as a link in a note does: the graph's tab becomes the note, and ⌘[ comes back to the graph as you left it — the same picture, the same view, the note picked |
| **⌘-click** or **⌘↵** | Opens it in a tab of its own, and the graph stays where it is |
| **esc** | Lets go of the way, then of the note |
| click a **thread** | Opens it on the left |
| **double-click** the ground | Fits the whole graph |

`checks/graph.js` holds the app's side: ⌥5 opening the graph on the right in a
tab of its own, beside the left pane, which it leaves as it was, picking the
note it was opened from with the panel about it; every note the vault has and
every line LINKED FROM says, no more, the shelf holding exactly the notes with
no links; the panel's LINKS being the note's links, each two-way one marked ⇄;
esc letting go; the keystones listed being the keystones drawn, in teal — a
hue of its own, readable on the sheet, and none of find's or the clock's — and
drawn plain with *keystones* off, kept in the state file; the pointer naming
each note in turn while every other name holds still (red while the names
followed the pointer); a click picking the note and staying in the graph; a
⇧-click drawing and listing the shortest way, each step a link, and esc
letting go of the way first; *1 step* stepping back all but the note and its
neighbours, a lane switched off stepping back exactly its notes and kept, and
*week* exactly the notes written longer ago; a double-click and ↵ opening the
note in place and ⌘[ coming back to the same view with it picked, the vault's
read a beat later building nothing new (red while every read was a new graph,
which put out a hover landing in that beat); ⌘-click a tab of its own with the
graph kept; *folders* and *clusters* cutting it, kept in the state file; a note
written while the pointer rests on another drawn with its line at the next
sweep, the note under the pointer still lit (red while a rebuild let go of
it); and ⌥5, the chip and ⌘K putting it away and bringing it
back. `checks/graph.mjs` holds the rest: no two dots overlapping at three
thousand notes (red without the room each keeps), sixteen hundred much-linked
notes standing evenly, none pressed against two others (red while a note's
push stopped dead at a fixed distance, which strung the notes on circles round
every crowd), the shelf's place and order,
names claiming their first free place, and what a keystone, an island, a
mainland, the notes a note holds, the shortest way, the notes two steps off,
shared neighbours, the links between grounds and the clusters are, over small
vaults made to have each.
