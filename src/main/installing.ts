import { BrowserWindow } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEV, devEnv } from './dev'
import { installingPage, PANEL } from './installingPage'
import { t } from '../shared/i18n.ts'

/*
 * "INSTALLING THE UPDATE", WHILE IT GOES IN.
 *
 * Quitting with an update ready, or Restart now, used to end the app at once
 * and leave the install to finish out of sight — half a minute in which
 * opening Lanes again made the install give up. Now the windows are put away
 * and this small panel stands where the window was, saying what is happening,
 * for as long as the copy before quitting takes (update.ts, `swap.sh
 * --stage`); when it goes, the update is a second from in. A panel of its
 * own, not a sheet over the window: the window is what is closing, and with
 * every window already closed there would be nothing to draw a sheet on.
 *
 * The page is installingPage.ts: no script, words escaped, the app's tokens
 * for the theme it is in. In development, what the panel showed is kept
 * beside the run's follow home (`installing.png`), for a check to look at.
 */

let panel: BrowserWindow | null = null

/** Where the panel stands: over the middle of the window it replaces, or the screen's. */
function placeOver(windows: BrowserWindow[]): { x: number; y: number } | undefined {
  const main = windows.slice().sort((a, b) => {
    const x = a.getBounds()
    const y = b.getBounds()
    return y.width * y.height - x.width * x.height
  })[0]
  if (!main) return undefined
  const b = main.getBounds()
  return { x: Math.round(b.x + (b.width - PANEL.width) / 2), y: Math.round(b.y + (b.height - PANEL.height) * 0.4) }
}

/**
 * Puts the windows away and shows the panel. Resolves once it is on screen,
 * with what undoes both — for a restart whose install could not be started.
 */
export async function showInstalling(reopen: boolean, dark: boolean): Promise<() => void> {
  const shown = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible() && w !== panel)
  const at = placeOver(shown)
  for (const w of shown) w.hide()
  panel?.destroy()
  const p = new BrowserWindow({
    ...PANEL,
    ...(at ?? {}),
    center: !at,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: true,
    title: t('Installing the update'),
    backgroundColor: dark ? '#1e1e1c' : '#ffffff',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, spellcheck: false }
  })
  panel = p
  const words = {
    label: t('Lanes · Update'),
    title: t('Installing the update'),
    line: reopen ? t('Lanes opens again by itself when it is done.') : t('Lanes closes by itself when it is done.')
  }
  await p.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(installingPage(words, dark))}`)
  if (p.isDestroyed()) return () => undefined
  p.show()
  const home = DEV ? devEnv('LANES_FOLLOW_HOME') : undefined
  if (home) {
    // A frame to paint in, then what it showed.
    await new Promise((r) => setTimeout(r, 250))
    if (!p.isDestroyed()) {
      try {
        writeFileSync(join(home, 'installing.png'), (await p.webContents.capturePage()).toPNG())
      } catch {
        /* a check finds no picture, and says so */
      }
    }
  }
  return () => {
    if (!p.isDestroyed()) p.destroy()
    if (panel === p) panel = null
    for (const w of shown) if (!w.isDestroyed()) w.show()
  }
}

/** The panel, while it is up: brought forward when the app is asked to come forward. */
export function installingPanel(): BrowserWindow | null {
  return panel && !panel.isDestroyed() ? panel : null
}
