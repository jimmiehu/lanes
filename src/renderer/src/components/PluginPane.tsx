import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { APPS_PROTOCOL, hostStyleVariables, pluginUrl, readRpc, RPC, type PluginStatus, type RpcId } from '@shared/plugins'
import { isArtifactPath, WINDOW_KEYS, type WindowKey } from '@shared/artifacts'
import { t } from '@shared/i18n'
import { KEPT_AWAY } from './ArtifactPane'

/**
 * A PLUGIN'S SCREEN, AND LANES SPEAKING TO IT AS AN MCP APPS HOST.
 *
 * The screen is the HTML its engine publishes for the section's `ui://`
 * address, served by main under `lanes-plugin://<plugin>/<section>` with a
 * policy that reaches nothing (shared/plugins.ts), in a frame that runs
 * scripts and nothing else: no same origin, no popups, no forms, no top
 * navigation. All it can do is post messages to this window, and this window
 * answers only messages from that frame's own window, in JSON-RPC 2.0, the
 * way io.modelcontextprotocol/ui (2026-01-26) says a host answers a view:
 *
 *  - `ui/initialize` → what Lanes is and offers, and the host context: the
 *    theme, the colours and fonts as CSS variables, the size it has.
 *  - `tools/call`, `resources/read` → passed to its own engine through main,
 *    which holds a call to the tools its engine lets a screen call.
 *  - `ui/open-link` → a web address opened outside, through main's one door.
 *  - `ui/message` → the words put in a thread's composer, never sent: the
 *    person reads them and sends them, or not. Only while the screen has the
 *    focus, and once a second.
 *  - `ui/request-display-mode` → `fullscreen` is the whole window (⌥3).
 *  - `ui/update-model-context`, `ping`, `notifications/message` → taken.
 *
 * And Lanes tells it `ui/notifications/host-context-changed` when the theme
 * or its size changes, and passes on what its engine says on its own (an MCP
 * notification, such as `notifications/resources/updated`), as it was said.
 *
 * One Lanes word beside the spec: `lanes/key` {key}, a window chord the
 * screen heard with the caret in it (⌥1, ⌘K…), run by the window as if typed
 * there — only while the screen has the focus.
 *
 * And the plugin's RITUALS (`metadata.lanes.rituals`, shared/plugins.ts),
 * which Lanes runs in threads of their own: `lanes/rituals` → how each stands;
 * `lanes/ritual-run` {id} → one run now, in the background; `lanes/ritual-
 * schedule` {id, on} → its schedule switched; `lanes/ritual-open` {id} → its
 * last run's thread in front. All but the first only while the screen has the
 * focus, and once a second. Lanes tells it `notifications/lanes/rituals`
 * {rituals} whenever a run starts, ends, or stops on a question.
 *
 * And its WINDOW: `lanes/window` {to: 'own' | 'back'} → the section in a
 * window of its own (another screen), or back in the app's pane — only while
 * the screen has the focus, and once a second. Offered as hostCapabilities
 * `lanes.window` {detached}; the host context's `safeAreaInsets` says what
 * of its edge the window's lights stand over.
 *
 * And a THREAD of its own: `lanes/thread-new` {text, title?} → a new thread in
 * the threads' pane, started with that text as its first message (the screen's
 * "Work on this with Claude") — only while the screen has the focus, and once
 * a second. Offered as hostCapabilities `lanes.threads`.
 *
 * And the vault's PAGES: `lanes/open-page` {path} → a vault page (`.html`, by
 * its vault path) opened on the right in a tab of its own — only while the
 * screen has the focus, and once a second. Offered as `lanes.pages`.
 *
 * Shown in a pane or a window, the screen has the whole of it: no tab row, no
 * head. Until it is up, or when it cannot be, a word over its middle says why.
 */

const MESSAGE_GAP_MS = 1000

type Theme = 'light' | 'dark'
const themeNow = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

export interface PluginBridge {
  reload: () => void
}

export default function PluginPaneBody({
  plugin,
  section,
  title,
  active,
  padX,
  full,
  header,
  status,
  error,
  staged,
  reloadAsked,
  insetLeft = 0,
  windowed = false,
  onKey,
  onMessage,
  onStage,
  onOpenThread,
  onWindow,
  onNewThread,
  onOpenPage
}: {
  plugin: string
  section: string
  title: string
  active: boolean
  padX: string
  full: boolean
  header: ((tail: React.ReactNode) => React.ReactNode) | null
  status: PluginStatus | null
  error: string | null
  staged: boolean
  reloadAsked: number
  /** What of its left edge the window's lights stand over, in px. */
  insetLeft?: number
  /** Shown in a window of its own, not in a pane. */
  windowed?: boolean
  onKey: (key: WindowKey) => void
  onMessage: (text: string) => void
  onStage: () => void
  /** A ritual's thread, brought to the front of the threads' pane. */
  onOpenThread: (sessionId: string) => void
  /** Into a window of its own, or back into the app's pane. */
  onWindow?: (to: 'own' | 'back') => void
  /** A new thread, started with the screen's words. */
  onNewThread?: (text: string, title: string) => void
  /** A vault page, opened in a tab of its own; false when there is no such page. */
  onOpenPage?: (path: string) => Promise<boolean>
}): React.JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [load, setLoad] = useState(0)
  const [ready, setReady] = useState(false)
  const latest = useRef({ onKey, onMessage, onStage, onOpenThread, onWindow, onNewThread, onOpenPage, staged, insetLeft, windowed })
  latest.current = { onKey, onMessage, onStage, onOpenThread, onWindow, onNewThread, onOpenPage, staged, insetLeft, windowed }
  const said = useRef(0)

  // ↻, and a reload asked from outside (⌘R on the section in front).
  useEffect(() => {
    if (reloadAsked) setLoad((n) => n + 1)
  }, [reloadAsked])

  useEffect(() => {
    setReady(false)
    const post = (m: object): void => frame.current?.contentWindow?.postMessage(m, '*')
    const reply = (id: RpcId, result: unknown): void => post({ jsonrpc: '2.0', id, result })
    const fail = (id: RpcId, code: number, message: string): void => post({ jsonrpc: '2.0', id, error: { code, message } })
    const size = (): { width: number; height: number } => {
      const r = frame.current?.getBoundingClientRect()
      return { width: Math.round(r?.width ?? 0), height: Math.round(r?.height ?? 0) }
    }
    const context = (): object => ({
      theme: themeNow(),
      styles: { variables: hostStyleVariables() },
      displayMode: latest.current.staged ? 'fullscreen' : 'inline',
      availableDisplayModes: ['inline', 'fullscreen'],
      containerDimensions: size(),
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: Math.max(0, Math.round(latest.current.insetLeft)) },
      locale: document.documentElement.lang || navigator.language,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      platform: 'desktop',
      userAgent: 'Lanes'
    })
    let initialized = false
    const focused = (): boolean => document.activeElement === frame.current

    const heard = (e: MessageEvent): void => {
      const win = frame.current?.contentWindow
      // Only from this frame's own window, never from anything else that posts.
      if (!win || e.source !== win) return
      const m = readRpc(e.data)
      if (!m) return
      if ('method' in m && 'id' in m) {
        const { id, method, params } = m
        const p = (typeof params === 'object' && params !== null ? params : {}) as Record<string, unknown>
        switch (method) {
          case 'ui/initialize':
            reply(id, {
              protocolVersion: APPS_PROTOCOL,
              hostInfo: { name: 'Lanes', version: '1' },
              hostCapabilities: {
                openLinks: {},
                serverTools: {},
                serverResources: {},
                logging: {},
                lanes: {
                  rituals: {},
                  ...(latest.current.onWindow ? { window: { detached: latest.current.windowed } } : null),
                  ...(latest.current.onNewThread ? { threads: {} } : null),
                  ...(latest.current.onOpenPage ? { pages: {} } : null)
                }
              },
              hostContext: context()
            })
            return
          case 'ping':
            reply(id, {})
            return
          case 'tools/call':
          case 'resources/read':
            void window.lanes.pluginCall(plugin, method, params).then(
              (r) => {
                if (!r) fail(id, RPC.denied, 'refused')
                else if (r.error) fail(id, r.error.code, r.error.message)
                else reply(id, r.result ?? {})
              },
              () => fail(id, RPC.internal, 'failed')
            )
            return
          case 'ui/open-link': {
            const url = typeof p.url === 'string' ? p.url : ''
            if (!/^https?:\/\//i.test(url)) return fail(id, RPC.badParams, 'only web addresses open')
            // The window's own open goes through main's one door to the outside (openOutside).
            window.open(url, '_blank', 'noopener')
            reply(id, {})
            return
          }
          case 'ui/message': {
            const blocks = Array.isArray(p.content) ? p.content : p.content ? [p.content] : []
            const text = blocks
              .map((b) => (typeof b === 'object' && b !== null && (b as { type?: unknown }).type === 'text' ? String((b as { text?: unknown }).text ?? '') : ''))
              .filter(Boolean)
              .join('\n\n')
              .slice(0, 20_000)
            if (!text.trim()) return fail(id, RPC.badParams, 'no text')
            if (!focused()) return fail(id, RPC.denied, 'only after a press on the screen')
            const at = Date.now()
            if (at - said.current < MESSAGE_GAP_MS) return fail(id, RPC.denied, 'too fast')
            said.current = at
            latest.current.onMessage(text)
            reply(id, {})
            return
          }
          case 'ui/request-display-mode': {
            const want = p.mode === 'fullscreen' ? 'fullscreen' : 'inline'
            const now = latest.current.staged ? 'fullscreen' : 'inline'
            if (want !== now && focused()) latest.current.onStage()
            reply(id, { mode: focused() || want === now ? want : now })
            return
          }
          case 'ui/update-model-context':
            reply(id, {})
            return
          case 'lanes/window': {
            const to = p.to === 'own' || p.to === 'back' ? p.to : null
            if (!to) return fail(id, RPC.badParams, 'own or back')
            const fn = latest.current.onWindow
            if (!fn || (to === 'own') === latest.current.windowed) return fail(id, RPC.denied, 'not here')
            if (!focused()) return fail(id, RPC.denied, 'only after a press on the screen')
            const at = Date.now()
            if (at - said.current < MESSAGE_GAP_MS) return fail(id, RPC.denied, 'too fast')
            said.current = at
            reply(id, { ok: true })
            fn(to)
            return
          }
          case 'lanes/thread-new': {
            const text = typeof p.text === 'string' ? p.text.slice(0, 20_000) : ''
            const title = typeof p.title === 'string' ? p.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
            if (!text.trim()) return fail(id, RPC.badParams, 'no text')
            const fn = latest.current.onNewThread
            if (!fn) return fail(id, RPC.denied, 'not here')
            if (!focused()) return fail(id, RPC.denied, 'only after a press on the screen')
            const at = Date.now()
            if (at - said.current < MESSAGE_GAP_MS) return fail(id, RPC.denied, 'too fast')
            said.current = at
            reply(id, { ok: true })
            fn(text, title)
            return
          }
          case 'lanes/open-page': {
            const path = typeof p.path === 'string' ? p.path.trim() : ''
            const fine =
              path.length > 0 && path.length <= 400 && isArtifactPath(path) && !path.startsWith('/') && !path.split('/').some((x) => x === '..' || x === '.' || !x)
            if (!fine) return fail(id, RPC.badParams, 'a vault page, by its vault path')
            const fn = latest.current.onOpenPage
            if (!fn) return fail(id, RPC.denied, 'not here')
            if (!focused()) return fail(id, RPC.denied, 'only after a press on the screen')
            const at = Date.now()
            if (at - said.current < MESSAGE_GAP_MS) return fail(id, RPC.denied, 'too fast')
            said.current = at
            void fn(path).then(
              (ok) => (ok ? reply(id, { ok: true }) : fail(id, RPC.badParams, 'no such page')),
              () => fail(id, RPC.internal, 'failed')
            )
            return
          }
          case 'lanes/rituals':
            void window.lanes.pluginRituals(plugin).then(
              (rituals) => reply(id, { rituals }),
              () => fail(id, RPC.internal, 'failed')
            )
            return
          case 'lanes/ritual-run':
          case 'lanes/ritual-schedule':
          case 'lanes/ritual-open': {
            const ritual = typeof p.id === 'string' ? p.id : ''
            if (!ritual) return fail(id, RPC.badParams, 'no ritual')
            if (!focused()) return fail(id, RPC.denied, 'only after a press on the screen')
            const at = Date.now()
            if (at - said.current < MESSAGE_GAP_MS) return fail(id, RPC.denied, 'too fast')
            said.current = at
            if (method === 'lanes/ritual-run') {
              void window.lanes.pluginRitualRun(plugin, ritual).then(
                (r) => (r.ok ? reply(id, { ok: true }) : fail(id, RPC.denied, r.why)),
                () => fail(id, RPC.internal, 'failed')
              )
            } else if (method === 'lanes/ritual-schedule') {
              if (typeof p.on !== 'boolean') return fail(id, RPC.badParams, 'on or off')
              void window.lanes.pluginRitualSchedule(plugin, ritual, p.on).then(
                (ok) => (ok ? reply(id, { ok: true }) : fail(id, RPC.denied, 'it has no schedule')),
                () => fail(id, RPC.internal, 'failed')
              )
            } else {
              void window.lanes.pluginRituals(plugin).then((all) => {
                const thread = all.find((x) => x.id === ritual)?.thread
                if (!thread) return fail(id, RPC.denied, 'it has not run')
                latest.current.onOpenThread(thread)
                reply(id, { ok: true })
              })
            }
            return
          }
          default:
            fail(id, RPC.noMethod, 'Lanes does not offer this')
            return
        }
      }
      if ('method' in m) {
        if (m.method === 'ui/notifications/initialized') {
          initialized = true
          setReady(true)
        } else if (m.method === 'lanes/key') {
          const key = (m.params as { key?: unknown } | undefined)?.key
          if (focused() && typeof key === 'string' && (WINDOW_KEYS as readonly string[]).includes(key)) latest.current.onKey(key as WindowKey)
        }
        // size-changed and notifications/message: the screen fills its pane, and its log is its own.
      }
    }
    window.addEventListener('message', heard)

    // What its engine says on its own, passed on as said.
    const offNote = window.lanes.onPluginNote((n) => {
      if (n.plugin !== plugin || !initialized) return
      if (typeof n.method !== 'string' || !n.method.startsWith('notifications/')) return
      post({ jsonrpc: '2.0', method: n.method, ...(n.params === undefined ? null : { params: n.params }) })
    })

    // The theme or its size changed: said once the screen is listening.
    const changed = (): void => {
      if (initialized) post({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: context() })
    }
    const themeWatch = new MutationObserver(changed)
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    let sized = 0
    const sizeWatch = new ResizeObserver(() => {
      cancelAnimationFrame(sized)
      sized = requestAnimationFrame(changed)
    })
    if (frame.current) sizeWatch.observe(frame.current)

    return () => {
      window.removeEventListener('message', heard)
      offNote()
      themeWatch.disconnect()
      sizeWatch.disconnect()
      cancelAnimationFrame(sized)
      if (initialized) post({ jsonrpc: '2.0', id: `teardown-${Date.now()}`, method: 'ui/resource-teardown', params: {} })
    }
  }, [plugin, section, load])

  // Shown or hidden, staged or not, under the lights or clear of them: the screen is told.
  useEffect(() => {
    if (!ready) return
    frame.current?.contentWindow?.postMessage(
      {
        jsonrpc: '2.0',
        method: 'ui/notifications/host-context-changed',
        params: { displayMode: staged ? 'fullscreen' : 'inline', safeAreaInsets: { top: 0, right: 0, bottom: 0, left: Math.max(0, Math.round(insetLeft)) } }
      },
      '*'
    )
  }, [staged, ready, insetLeft])

  const trouble = status === 'failed' || status === 'changed' || status === 'broken' || status === 'off'
  const words =
    status === 'starting'
      ? t('starting its engine…')
      : status === 'running'
        ? ready
          ? ''
          : t('opening…')
        : status === 'changed'
          ? t('changed since you trusted it — see Settings → Plugins')
          : status === 'off'
            ? t('switched off in Settings → Plugins')
            : status === 'failed' || status === 'broken'
              ? (error ?? t('its engine stopped'))
              : ''

  const action = (label: string, hint: string, fn: () => void): React.JSX.Element => (
    <button
      type="button"
      title={hint}
      onClick={fn}
      style={{ all: 'unset', cursor: 'pointer', font: '500 10px var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--mute)' }}
    >
      {label}
    </button>
  )

  const style: CSSProperties = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', ...(active ? null : KEPT_AWAY) }
  return (
    <div
      ref={box}
      data-plugin-screen={active ? `${plugin}/${section}` : undefined}
      data-plugin-kept={`${plugin}/${section}`}
      data-ready={ready ? '1' : '0'}
      style={style}
    >
      {full || !active || !header ? null : (
        <div data-plugin-head="1" style={{ flex: 'none', padding: `0 ${padX} 9px` }}>
          {header(
            <>
              <div
                style={{
                  flex: '0 1 auto',
                  minWidth: 0,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  font: '400 11px var(--sans)',
                  color: trouble ? 'var(--ink)' : 'var(--mute)'
                }}
              >
                {words}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none', margin: '0 4px 0 6px' }}>
                {action(t('reload'), t('Load the screen again'), () => setLoad((n) => n + 1))}
                {status === 'failed' || status === 'broken' ? action(t('log'), t('Open its engine’s log'), () => void window.lanes.pluginLog(plugin)) : null}
              </div>
            </>
          )}
        </div>
      )}
      <iframe
        ref={frame}
        data-plugin-frame={active ? '1' : undefined}
        title={title}
        // Scripts and nothing else. Never allow-same-origin, allow-popups,
        // allow-top-navigation, allow-forms or allow-modals: a link goes out
        // by asking (`ui/open-link`).
        sandbox="allow-scripts"
        src={`${pluginUrl(plugin, section)}?r=${load}`}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          border: 0,
          borderTop: full ? 0 : '1px solid var(--div)',
          background: 'var(--sheet, transparent)'
        }}
      />
      {/* No head to say it in: until the screen is up, or when it cannot be, a word over its middle. */}
      {full && active && words ? (
        <div
          data-plugin-word="1"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
            background: trouble ? 'var(--sheet)' : 'transparent',
            pointerEvents: trouble ? 'auto' : 'none'
          }}
        >
          <div style={{ font: '400 13px var(--sans)', color: trouble ? 'var(--ink)' : 'var(--mute)', textAlign: 'center', maxWidth: 420, lineHeight: 1.45 }}>{words}</div>
          {trouble ? (
            <div style={{ display: 'flex', gap: 14 }}>
              {action(t('reload'), t('Load the screen again'), () => setLoad((n) => n + 1))}
              {status === 'failed' || status === 'broken' ? action(t('log'), t('Open its engine’s log'), () => void window.lanes.pluginLog(plugin)) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
