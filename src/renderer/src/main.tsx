import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import PrintView from './components/PrintView'
import Setup from './components/Setup'
import PluginWindow from './components/PluginWindow'
import QuickPrompt from './components/QuickPrompt'
import './styles/global.css'
import { setLang } from '@shared/i18n'

// dev: surface renderer errors to the capture harness
;(window as unknown as { __errs: string[] }).__errs = []
window.addEventListener('error', (e) => (window as unknown as { __errs: string[] }).__errs.push(String(e.message)))
window.addEventListener('unhandledrejection', (e) => (window as unknown as { __errs: string[] }).__errs.push('rejection: ' + String(e.reason)))

/**
 * `?print=<vault-relative path>` mounts the note ALONE, for a hidden window
 * that exists only to be turned into a PDF.
 *
 * The same bundle, the same stylesheet, the same document engine — a print
 * renderer that shared none of those would be a second answer to "what does a
 * note look like", and the two would drift the first time either moved. What
 * this branch skips is the app: no rail, no panes, no transport, nothing that
 * would put chrome on the page or start a CLI session in a window nobody can
 * see.
 *
 * NOT StrictMode. Its double-invoked effects would fire the readiness signal
 * twice and, worse, run the note read twice in a window whose whole life is
 * measured in the milliseconds before `printToPDF`.
 */
const printing = new URLSearchParams(window.location.search).get('print')
// A print window is told its language in the URL; the app sets its own from the setting.
if (printing && new URLSearchParams(window.location.search).get('lang') === 'de') setLang('de')

/**
 * `?setup=1` is the setup window (main's setup.ts): the same bundle on its
 * own screen, before there is a folder — so nothing of the app is mounted
 * that would ask for one.
 */
const setup = new URLSearchParams(window.location.search).get('setup') === '1'

/**
 * `?plugin=<id>&section=<id>` is a plugin's section in a window of its own
 * (main's pluginWindows.ts): its screen alone, nothing of the app around it.
 */
const sectionWindow = (() => {
  const q = new URLSearchParams(window.location.search)
  const plugin = q.get('plugin')
  const section = q.get('section')
  return plugin && section ? { plugin, section } : null
})()

/**
 * `?quick=1` is the quick prompt's panel (main's quickPrompt.ts): one field,
 * over whatever app is in front, and nothing of the app around it.
 */
const quick = new URLSearchParams(window.location.search).get('quick') === '1'

createRoot(document.getElementById('root') as HTMLElement).render(
  quick ? (
    <StrictMode>
      <QuickPrompt />
    </StrictMode>
  ) : printing ? (
    <PrintView path={printing} />
  ) : setup ? (
    <StrictMode>
      <Setup />
    </StrictMode>
  ) : sectionWindow ? (
    <StrictMode>
      <PluginWindow plugin={sectionWindow.plugin} section={sectionWindow.section} />
    </StrictMode>
  ) : (
    <StrictMode>
      <App />
    </StrictMode>
  )
)
