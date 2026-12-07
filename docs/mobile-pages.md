# Artifacts on the iPhone

How the Lanes iPhone app shows an artifact, and how to write a phone version of one.

Lanes ships this file and writes it into every folder it opens, as `.lanes/mobile-pages.md`,
each time it starts. Every thread is told to read it there before it writes a phone version,
so nobody needs to paste it into a thread. When the iPhone app changes what a page can do,
change this file in the same commit: the next Lanes update brings it to every thread.

## The short version

- Any `.html` page in the vault already opens on the phone, at phone width. A page that
  is responsive needs nothing more.
- When the Mac layout does not work small, write a **phone version** beside it:
  `name.mobile.html` next to `name.html`, in the same folder. The phone opens that one.
- The two files are **one artifact**: one row in the phone's list, one star, one home,
  one log of acts, one saved state. Both belong to `name.html`.
- Keep `<title>` the same in both. The phone's list and navigator use the main page's title.

## Where the phone finds pages

- **Start**: the Home page and the starred pages, set on the Mac (the ★ in the page's
  header, ⌥⌘1–9). Star `name.html`, not `name.mobile.html`.
- **Changed lately**: the newest pages.
- **All artifacts**: every page, grouped by folder.
- **The navigator** (tap the page's name at the top): this page and its path, the start
  pages, the threads that worked on it, other pages in its folder, and the pages you came
  through. It also searches every page.
- **The strip** below a page: back and forward, and the start pages as tiles.

On the Mac, `name.mobile.html` is listed as a page of its own. Open `name.html` there.

## The head of a phone version

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <title>Same title as name.html</title>
  <link rel="stylesheet" href="/ui/lanes-ui.css">  <!-- Lanes UI, if the main page uses it -->
</head>
```

## Layout

- One column, **320 to 430 CSS pixels wide** (iPhone SE to Pro Max). Nothing wider than 320
  px is fixed. No sideways scrolling of the page. Put a wide table in its own
  `overflow-x: auto` box.
- Text at least **16 px**. Smaller inputs make iOS zoom in.
- Tap targets at least **44 × 44 px**, with room between them.
- **Nothing on hover only.** Whatever hover shows must also show on a tap.
- Light and dark: use `prefers-color-scheme`. The phone follows the system setting.
- Pad with `env(safe-area-inset-left/right/bottom)`, with a fallback. It does no harm, and
  it keeps the page right at the screen's edges.
- Lanes' own bars sit above and below the page and tuck away as you scroll down. Leave the
  top of the page for its name or a short header. Don't add a second title bar.
- Pull down at the top reloads the page.
- To style for the phone only, `window.lanes.device` is `"phone"` there, and
  `<html data-lanes-device="phone">` is set before the page's own scripts run:
  `[data-lanes-device="phone"] .sidebar { display: none }`.

## What loads

The rules are the same as on the Mac. The phone uses the same policy, sent by the Mac.

- **From the vault**: files beside the page (`style.css`, `data.js`, images, fonts) and
  root paths from the vault's top (`/ui/lanes-ui.css`). Inline styles and scripts work.
- **Nothing from the web**, no CDN scripts and no web fonts, unless *Let artifacts load from
  the web* is on in Lanes' settings on the Mac. The phone follows that setting.
- **No `fetch()` or XHR.** Put data in a script file beside the page (`data.js` with
  `window.DATA = {…}`), or inline. A reader that updates the data rewrites that file.
- No iframes, no `<form>` that posts, no `<object>`.
- Each file is fetched from the Mac over Tailscale whenever the page opens, with no cache.
  So keep pages light: compress images and keep one file at most **8 MB**.
- `localStorage` works but stays on the phone. Use `window.lanes.state` for anything the
  Mac should see too.

## Links

- To another page, link the **main** file: `<a href="other.html">`. It opens in the same
  viewer, and the phone takes `other.mobile.html` itself when there is one. Never link to
  a `.mobile.html` file.
- A link to a note (`notes/plan.md`) opens that note in the app.
- `https:` links open in Safari, and only when you tap them. A page cannot navigate to the
  web by itself.
- `target="_blank"` and `window.open` never open a second window. They act as a plain
  link: a vault page opens in the same viewer, a note as a note.

## `window.lanes` on the phone

This works the same as on the Mac. Calls from the phone version count for the main page.

| Call | On the phone |
| --- | --- |
| `lanes.device` | `"phone"`. It does not exist on the Mac. |
| `lanes.draft(label, text)` | Works only right after a tap. Returns `true`. The phone opens a sheet to edit the words, then send them to a thread that worked on this page, another recent thread, or a new one. |
| `lanes.act(intent)` | Returns a Promise. One tap gives one act. The act goes into the main page's log on the Mac (`.lanes/actions/<folder>/name.html.jsonl`), where its reader picks it up. |
| `lanes.onStatus(cb)` | Gets the acts' status as the reader reports it. The phone checks every 3 seconds while the page is open. |
| `lanes.onHome(cb)` | Called when you tap the page's own tile in the strip while it is the Home page. The page also scrolls back to the top. |
| `lanes.state.get()` | The saved state shared with the Mac version, or `null`. |
| `lanes.state.set(obj)` | Works only after a tap on the page. Takes a JSON object of at most 64 KB. Shared with the Mac version. |

When the Mac is away (asleep, off Tailscale, or Lanes closed), calls resolve with
`{ ok: false, reason: "not-ready" }` after 30 seconds. Write the page so it still reads
well when that happens.

## A checklist for a thread

1. Read `name.html` and keep its data, acts and state as they are.
2. Write `name.mobile.html` beside it, with the head above and the same `<title>`.
3. Use one column. Put the most-used parts first. Make tap targets 44 px or more. Leave
   nothing on hover only.
4. Share the main page's data files (`data.js`, `/ui/…`) rather than copying them.
5. Link other pages by their main file.
6. Test at 375 px wide in light and dark mode. Check that nothing scrolls sideways.

## What changed

Newest first. When you revise a phone version, check here for rules newer than the page.

- **7 December 2026**: the phone keeps the files of each page it showed and opens them from
  there while the Mac is away, so a page should read sensibly with its acts and state
  unanswered (`window.lanes.act` and `state` fail until the Mac is back): show what the page
  already has, and say an action waits rather than spinning.
- **2 December 2026**: links with `target="_blank"` (and `window.open`) to a note or a page
  now open it on the phone too; before, a tap on one did nothing.
- **1 December 2026**: the first version. Lanes keeps this file in `.lanes/` and every
  thread is told to read it.
