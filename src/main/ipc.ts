import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { fromMainFrame } from './ipcGuard'

/**
 * EVERY CHANNEL IS OPENED HERE, AND ANSWERS A WINDOW'S OWN PAGE ONLY.
 *
 * Before a handler runs, the message is asked where it came from
 * (`fromMainFrame`): a window's main frame, or nothing. A frame inside the
 * window — an artifact's page — is answered with nothing at all, whatever it
 * sends and however it found the way. This is the one module that may take
 * `ipcMain`; checks/ipc-paths.mjs holds the source to that.
 */

/** A channel the window `invoke`s. Refused, it answers null. */
export function handle<A extends unknown[], R>(
  channel: string,
  fn: (e: IpcMainInvokeEvent, ...args: A) => R
): void {
  ipcMain.handle(channel, (e, ...args) => (fromMainFrame(e) ? fn(e, ...(args as A)) : null))
}

/**
 * A channel the window `send`s or `sendSync`s, and a way to stop listening.
 * Refused, a `sendSync` gets null back, and nothing runs.
 */
export function listen<A extends unknown[]>(
  channel: string,
  fn: (e: IpcMainEvent, ...args: A) => void
): () => void {
  const heard = (e: IpcMainEvent, ...args: unknown[]): void => {
    if (!fromMainFrame(e)) {
      e.returnValue = null
      return
    }
    fn(e, ...(args as A))
  }
  ipcMain.on(channel, heard)
  return () => ipcMain.removeListener(channel, heard)
}
