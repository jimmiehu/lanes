import { useEffect, useState } from 'react'
import type { PluginInfo, PluginWindowLook } from '@shared/plugins'
import type { WindowKey } from '@shared/artifacts'
import { setLang, t } from '@shared/i18n'
import { applyHighlight, applySkin, applyTheme, onSystemThemeChange } from '../lib/theme'
import PluginPaneBody from './PluginPane'

/**
 * A PLUGIN'S SECTION IN A WINDOW OF ITS OWN (`?plugin=<id>&section=<id>`,
 * main/pluginWindows.ts): its screen, edge to edge, and nothing of Lanes but
 * the window's lights — which stand over the screen's top left, so the screen
 * is told to keep that much clear (`safeAreaInsets`). The window is moved by
 * the strip along its top and the corner round the lights.
 *
 * The same screen, the same bridge (PluginPaneBody), the same engine in main.
 * What it asks that is the app's window's — words for a thread, a ritual's
 * thread, back into a pane — goes to that window through main.
 */

/** What of the window's left edge its lights stand over. */
const LIGHTS = 76

export default function PluginWindow({ plugin, section }: { plugin: string; section: string }): React.JSX.Element {
  const [look, setLook] = useState<PluginWindowLook | null>(null)
  const [info, setInfo] = useState<PluginInfo | null>(null)
  const [listed, setListed] = useState(false)
  const [reload, setReload] = useState(0)

  // The app's look, as Settings has it, and each change to it.
  useEffect(() => {
    void window.lanes.pluginWindowLook().then(setLook)
    return window.lanes.onLook(setLook)
  }, [])
  useEffect(() => {
    if (!look) return
    setLang(look.lang)
    applyTheme(look.theme, look.textScale, look.measure)
    applyHighlight(look.highlight)
    applySkin(look.skin)
    if (look.theme !== 'auto') return
    return onSystemThemeChange(() => applyTheme('auto', look.textScale, look.measure))
  }, [look])

  // Its plugin, and each change to it: switched off, changed, its engine stopped.
  useEffect(() => {
    const pick = (list: PluginInfo[]): void => {
      setInfo(list.find((p) => p.id === plugin) ?? null)
      setListed(true)
    }
    void window.lanes.pluginList().then(pick)
    return window.lanes.onPlugins(pick)
  }, [plugin])

  const sec = info?.sections.find((s) => s.id === section) ?? null
  const title = sec?.title ?? section
  useEffect(() => {
    document.title = title
  }, [title])

  // ⌘R from the menu: the screen loaded again (main sends it to this window).
  useEffect(() => window.lanes.onReloadPage(() => setReload((n) => n + 1)), [])

  /*
   * The window's keys, typed here or in the screen: its own key (⌥7…) puts it
   * back in the app's pane, as the screen's own button does. The app's other
   * keys belong to the app's window.
   */
  const own = sec?.key ? `alt+${sec.key.replace('⌥', '')}` : null
  const onKey = (key: WindowKey): void => {
    if (own && key === own) void window.lanes.pluginWindowAsk('back')
  }
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (!own || !e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
      if (e.code === `Digit${own.slice(4)}`) {
        e.preventDefault()
        void window.lanes.pluginWindowAsk('back')
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [own])

  const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--sheet)' }}>
      {/* The window is moved by its top edge, and by the corner its lights stand in. */}
      <div data-window-drag="1" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 12, zIndex: 5, ...drag }} />
      <div data-window-drag="1" style={{ position: 'absolute', left: 0, top: 0, width: LIGHTS, height: 52, zIndex: 5, ...drag }} />
      {listed && !sec ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', font: '400 13px var(--sans)', color: 'var(--mute)' }}>
          {t('no plugin has this section — see Settings → Plugins')}
        </div>
      ) : (
        <PluginPaneBody
          plugin={plugin}
          section={section}
          title={title}
          active
          padX="0px"
          full
          header={null}
          status={info ? info.status : null}
          error={info ? info.error : null}
          staged={false}
          reloadAsked={reload}
          insetLeft={LIGHTS}
          windowed
          onKey={onKey}
          onMessage={(text) => void window.lanes.pluginWindowAsk('message', text)}
          onStage={() => {}}
          onOpenThread={(sessionId) => void window.lanes.pluginWindowAsk('thread', sessionId)}
          onNewThread={(text, title) => void window.lanes.pluginWindowAsk('start', JSON.stringify({ text, title }))}
          onOpenPage={(path) => window.lanes.pluginWindowAsk('page', path)}
          onWindow={(to) => {
            if (to === 'back') void window.lanes.pluginWindowAsk('back')
          }}
        />
      )}
    </div>
  )
}
