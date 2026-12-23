import { useEffect, useState } from 'react'
import { k, t } from '@shared/i18n'
import type { PluginInfo, PluginStatus } from '@shared/plugins'

/**
 * SETTINGS → PLUGINS: WHAT LANES RUNS BESIDE ITSELF, AND WHAT IT TRUSTS.
 *
 * A plugin is a folder picked here — main's own dialog, never a path typed —
 * and it is trusted as it was when added: if its files change, it runs
 * nothing until *Trust this version*, asked in main's own dialog. Each one
 * says what it is, how its engine stands, and has two switches: on or off,
 * and whether threads load it (its skills, and its engine as a tool). Remove
 * forgets it; its folder stays.
 */

const SAID: Record<PluginStatus, string> = {
  off: k('Off.'),
  changed: k('Its files changed since you trusted it. It runs nothing until you trust this version.'),
  broken: k('It does not read as a plugin: {error}'),
  stopped: k('Ready. Its engine starts when one of its sections opens.'),
  starting: k('Its engine is starting…'),
  running: k('Its engine is running.'),
  failed: k('Its engine stopped: {error}')
}

function Switch({ on, label, onClick, mark }: { on: boolean; label: string; onClick: () => void; mark: string }): React.JSX.Element {
  return (
    <button
      type="button"
      data-plugin-switch={mark}
      data-on={on ? '1' : '0'}
      onClick={onClick}
      style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', font: '400 11px var(--sans)', color: 'var(--ink2, var(--ink))' }}
    >
      <span
        style={{
          width: 24,
          height: 14,
          borderRadius: 7,
          background: on ? 'var(--ink)' : 'var(--edge)',
          position: 'relative',
          flex: 'none',
          transition: 'background 120ms'
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: on ? 12 : 2,
            width: 10,
            height: 10,
            borderRadius: 5,
            background: 'var(--sheet, #fff)',
            transition: 'left 120ms'
          }}
        />
      </span>
      {label}
    </button>
  )
}

function Link({ label, onClick, mark }: { label: string; onClick: () => void; mark: string }): React.JSX.Element {
  return (
    <button
      type="button"
      data-plugin-do={mark}
      onClick={onClick}
      style={{ all: 'unset', cursor: 'pointer', font: '500 10px var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--mute)' }}
    >
      {label}
    </button>
  )
}

export default function PluginSettings(): React.JSX.Element {
  const [list, setList] = useState<PluginInfo[] | null>(null)
  const [why, setWhy] = useState<string | null>(null)

  useEffect(() => {
    void window.lanes.pluginList().then(setList)
    return window.lanes.onPlugins(setList)
  }, [])

  const add = async (): Promise<void> => {
    setWhy(null)
    const r = await window.lanes.pluginAdd()
    if (r && !r.ok) setWhy(r.why)
  }

  return (
    <div data-plugin-settings="1" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
        <div style={{ font: '600 12.5px var(--sans)' }}>{t('Plugins')}</div>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          data-plugin-add="1"
          onClick={() => void add()}
          style={{
            all: 'unset',
            cursor: 'pointer',
            padding: '4px 10px',
            border: '1px solid var(--edge)',
            borderRadius: 5,
            font: '500 11px var(--sans)'
          }}
        >
          {t('Add from folder…')}
        </button>
      </div>
      <div style={{ font: '400 10.5px/1.5 var(--sans)', color: 'var(--ink3)', maxWidth: 470 }}>
        {t(
          'A plugin is a Claude Code plugin folder. Its screens open as sections on the right, its engine runs beside Lanes, and threads can use its skills. Lanes trusts it as it is when you add it.'
        )}
      </div>
      {why ? (
        <div data-plugin-why="1" style={{ font: '400 11px var(--sans)', color: 'var(--ink)' }}>
          {t('Not added: {why}', { why })}
        </div>
      ) : null}
      {list && list.length === 0 ? (
        <div style={{ font: '400 11px var(--mono)', color: 'var(--mute)', padding: '10px 0' }}>{t('No plugins yet.')}</div>
      ) : null}
      {(list ?? []).map((p) => (
        <div
          key={p.id}
          data-plugin-row={p.id}
          data-status={p.status}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0', borderTop: '1px solid var(--div)' }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
            <div style={{ font: '600 12px var(--sans)' }}>{p.name}</div>
            {p.version ? <div style={{ font: '400 10px var(--mono)', color: 'var(--mute)' }}>{p.version}</div> : null}
            <div style={{ flex: 1 }} />
            {p.sections.map((s) => (
              <div key={s.id} style={{ font: '400 10px var(--mono)', color: 'var(--mute)' }}>
                {s.key ? `${s.title} ${s.key}` : s.title}
              </div>
            ))}
          </div>
          {p.description ? <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)', maxWidth: 470 }}>{p.description}</div> : null}
          <div
            data-plugin-said="1"
            style={{ font: '400 10.5px/1.5 var(--sans)', color: p.status === 'changed' || p.status === 'failed' || p.status === 'broken' ? 'var(--ink)' : 'var(--mute)' }}
          >
            {t(SAID[p.status], { error: p.error ?? '' })}
          </div>
          <div style={{ font: '400 10px var(--mono)', color: 'var(--faint)', overflowWrap: 'anywhere' }}>{p.folder}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <Switch on={p.enabled} label={t('On')} mark="enabled" onClick={() => void window.lanes.pluginSet(p.id, { enabled: !p.enabled })} />
            <Switch on={p.threads} label={t('Threads can use it')} mark="threads" onClick={() => void window.lanes.pluginSet(p.id, { threads: !p.threads })} />
            <div style={{ flex: 1 }} />
            {p.status === 'changed' ? <Link label={t('Trust this version')} mark="trust" onClick={() => void window.lanes.pluginTrust(p.id)} /> : null}
            <Link label={t('Log')} mark="log" onClick={() => void window.lanes.pluginLog(p.id)} />
            <Link label={t('Remove')} mark="remove" onClick={() => void window.lanes.pluginRemove(p.id)} />
          </div>
        </div>
      ))}
    </div>
  )
}
