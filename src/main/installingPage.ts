/*
 * THE "INSTALLING THE UPDATE" PANEL, as a page: what installing.ts loads into
 * its small window while an update goes in (update.ts).
 *
 * Pure and without electron, so checks/update.mjs can hold it: the words are
 * escaped, it carries no script (the window runs none), and it wears the
 * app's own tokens for the theme the app is in. The bar moves by CSS alone.
 */

export interface InstallingWords {
  /** The small caps label over it. */
  label: string
  title: string
  line: string
}

/** The panel's size: the window is made to it. */
export const PANEL = { width: 340, height: 112 }

const escape = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

/** The app's tokens (renderer/src/styles/tokens.css), for the two themes. */
const TOKENS = {
  light: { ground: '#ffffff', ink: '#191816', ink3: '#6e6961', mute: '#8b867c', track: '#e4e2da' },
  dark: { ground: '#1e1e1c', ink: '#f3f2ee', ink3: '#a29e95', mute: '#8b867c', track: '#3e3e3a' }
}

export function installingPage(words: InstallingWords, dark: boolean): string {
  const c = dark ? TOKENS.dark : TOKENS.light
  return `<!doctype html>
<html lang="en" data-installing="1">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${escape(words.title)}</title>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${c.ground}; cursor: default; user-select: none; -webkit-user-select: none; }
  /* No border or corners of its own: the window's, which macOS rounds and edges, are the panel's. */
  body { -webkit-app-region: drag; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; box-sizing: border-box; padding: 18px 20px 0; }
  .label { display: flex; align-items: center; gap: 7px; font: 500 9.5px ui-monospace, Menlo, monospace; letter-spacing: 0.12em; text-transform: uppercase; color: ${c.mute}; }
  .label svg { flex: none; }
  h1 { margin: 11px 0 0; font-size: 14px; font-weight: 600; letter-spacing: -0.005em; color: ${c.ink}; }
  p { margin: 4px 0 0; font-size: 11.5px; line-height: 1.45; color: ${c.ink3}; }
  .track { position: absolute; left: 20px; right: 20px; bottom: 18px; height: 2px; border-radius: 2px; background: ${c.track}; overflow: hidden; }
  .track i { position: absolute; top: 0; bottom: 0; width: 34%; border-radius: 2px; background: ${c.ink}; animation: go 1.3s cubic-bezier(.45,0,.55,1) infinite; }
  @keyframes go { from { left: -34%; } to { left: 100%; } }
  @media (prefers-reduced-motion: reduce) { .track i { animation: none; left: 0; width: 100%; opacity: .35; } }
</style>
</head>
<body>
  <div class="label"><svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true"><rect x="0" y="4" width="2.4" height="7" rx=".6" fill="${c.ink}"/><rect x="4.3" y="0" width="2.4" height="11" rx=".6" fill="${c.ink}"/><rect x="8.6" y="2.5" width="2.4" height="8.5" rx=".6" fill="${c.ink}"/></svg>${escape(words.label)}</div>
  <h1 data-installing-title="1">${escape(words.title)}</h1>
  <p data-installing-line="1">${escape(words.line)}</p>
  <div class="track" role="progressbar" aria-label="${escape(words.title)}"><i></i></div>
</body>
</html>`
}
