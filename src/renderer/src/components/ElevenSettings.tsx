import React, { useEffect, useState } from 'react'
import { k, t } from '@shared/i18n'
import { ELEVEN_MODELS, firstFor, voicesForLang, type ElevenModel, type ElevenVoice } from '@shared/eleven'
import type { SpeechLang } from '@shared/speech'
import { startReading } from '../lib/reader'

/**
 * SETTINGS → INTERFACE → READ ALOUD, WITH ELEVENLABS' VOICES.
 *
 * The key, pasted once and kept in the Mac's Keychain by main — this page is
 * told only that one is kept and its last four characters — then a voice for
 * each language from the account's own list, and the model. Each line read is
 * sent to ElevenLabs, and the note under it says so in as many words.
 */

/** What ElevenLabs' answers mean, said in Settings. */
export const TROUBLE_LONG: Record<string, string> = {
  key: k('ElevenLabs did not take this key.'),
  quota: k('ElevenLabs says the account has no characters left this month.'),
  voice: k('ElevenLabs does not know this voice any more. Pick another.'),
  busy: k('ElevenLabs is busy. Try again in a moment.'),
  offline: k('ElevenLabs could not be reached. Is this Mac online?'),
  failed: k('ElevenLabs did not answer as expected.')
}

/** And in the status bar, short: why the Mac's voice took over. */
export const TROUBLE_SHORT: Record<string, string> = {
  key: k('the key was refused'),
  quota: k('no characters left'),
  voice: k('the voice is gone'),
  busy: k('busy'),
  offline: k('not reachable'),
  failed: k('no answer'),
  off: k('switched off')
}

const MODEL_NAMES: Record<ElevenModel, string> = {
  eleven_multilingual_v2: 'Multilingual v2',
  eleven_v4: 'v4',
  eleven_flash_v2_5: 'Flash v2.5'
}

const MODEL_WHY: Record<ElevenModel, string> = {
  eleven_multilingual_v2: k('Steady and natural over long reading. ElevenLabs’ own default.'),
  eleven_v4: k('The newest: the most expressive, and the slowest to start a line.'),
  eleven_flash_v2_5: k('The quickest, at half the characters; a little flatter.')
}

const SAMPLE: Record<SpeechLang, string> = {
  en: 'This is how a note sounds in this voice.',
  de: 'So klingt eine Notiz in dieser Stimme.'
}

interface Props {
  voices: Partial<Record<SpeechLang, { id: string; name: string }>>
  model: string
  /** The voices, all of them: one picked, or both at once when the list first comes. */
  onVoices: (next: Partial<Record<SpeechLang, { id: string; name: string }>>) => void
  onModel: (model: ElevenModel) => void
  /** The rows the Mac's voices also use: the speed. */
  speed: React.ReactNode
}

export function ElevenSettings({ voices: picked, model, onVoices, onModel, speed }: Props): React.JSX.Element {
  const [key, setKey] = useState<{ kept: boolean; tail: string; safe: boolean } | null>(null)
  const [typed, setTyped] = useState('')
  const [list, setList] = useState<ElevenVoice[] | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  /** What ElevenLabs said, in its own words, when the list did not come. */
  const [detail, setDetail] = useState('')
  const [cleared, setCleared] = useState(false)

  useEffect(() => {
    let live = true
    void window.lanes.voiceKeyState().then((k) => live && setKey(k))
    return () => {
      live = false
    }
  }, [])

  // The account's voices, once a key is kept.
  useEffect(() => {
    if (!key?.kept) {
      setList(null)
      return
    }
    let live = true
    setTrouble(null)
    setDetail('')
    void window.lanes.voiceList().then((r) => {
      if (!live) return
      if ('voices' in r) setList(r.voices)
      else {
        setList([])
        setTrouble(r.trouble)
        setDetail(r.detail ?? '')
      }
    })
    return () => {
      live = false
    }
  }, [key?.kept, key?.tail])

  // A language with no voice picked gets the first that suits it, so Try works at once.
  useEffect(() => {
    if (!list?.length) return
    const next = { ...picked }
    for (const l of ['en', 'de'] as SpeechLang[]) {
      if (next[l]) continue
      const first = firstFor(list, l)
      if (first) next[l] = { id: first.id, name: first.name }
    }
    if (next.en !== picked.en || next.de !== picked.de) onVoices(next)
    // Only when the list arrives: a voice put back to none stays none.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list])

  const field: React.CSSProperties = {
    height: 28,
    padding: '0 8px',
    border: '1px solid var(--rule)',
    borderRadius: 6,
    font: '400 11px var(--sans)',
    background: 'var(--sheet)',
    color: 'var(--ink)',
    boxSizing: 'border-box',
    flex: 1,
    minWidth: 0,
    maxWidth: 300
  }
  const button: React.CSSProperties = {
    font: '500 11px var(--sans)',
    color: 'var(--ink)',
    border: '1px solid var(--edge)',
    borderRadius: 6,
    padding: '5px 10px',
    cursor: 'pointer',
    flex: 'none'
  }
  const label: React.CSSProperties = { width: 88, flex: 'none', font: '500 11.5px var(--sans)', color: 'var(--ink)' }
  const note: React.CSSProperties = { font: '400 10.5px/1.5 var(--sans)', color: 'var(--ink3)', maxWidth: 440 }

  const keep = async (): Promise<void> => {
    const k = await window.lanes.voiceKey(typed.trim())
    setKey(k)
    if (k.kept) setTyped('')
  }

  return (
    <div data-eleven-settings="1" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={label}>{t('API key')}</div>
        {key?.kept ? (
          <>
            <div data-eleven-key="kept" style={{ ...field, display: 'flex', alignItems: 'center', color: 'var(--ink3)', fontFamily: 'var(--mono)' }}>
              {t('kept in the Keychain · {tail}', { tail: key.tail })}
            </div>
            <div
              className="hoverable"
              data-eleven-forget-key="1"
              style={button}
              onClick={() => void window.lanes.voiceKey(null).then(setKey)}
            >
              {t('Forget')}
            </div>
          </>
        ) : (
          <>
            <input
              data-eleven-key="entry"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('Paste your ElevenLabs API key')}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void keep()
              }}
              style={field}
            />
            <div className="hoverable" data-eleven-keep="1" style={button} onClick={() => void keep()}>
              {t('Keep')}
            </div>
          </>
        )}
      </div>
      {key && !key.safe ? (
        <div style={{ ...note, color: 'var(--ink)' }}>{t('This Mac cannot keep a key encrypted, so none is kept.')}</div>
      ) : null}
      {trouble ? (
        <div data-eleven-trouble={trouble} style={{ ...note, color: 'var(--ink)' }}>
          {t(TROUBLE_LONG[trouble] ?? TROUBLE_LONG.failed)}
          {/* ElevenLabs' own answer, as it came: the status and its words, to look up or pass on. */}
          {detail ? (
            <div
              data-eleven-detail={detail}
              style={{ font: '400 10.5px/1.5 var(--mono)', color: 'var(--ink3)', userSelect: 'text', overflowWrap: 'anywhere' }}
            >
              {t('ElevenLabs answered: {what}', { what: detail })}
            </div>
          ) : null}
        </div>
      ) : null}

      {key?.kept
        ? (['en', 'de'] as SpeechLang[]).map((l) => {
            const options = list ? voicesForLang(list, l) : []
            const chosen = picked[l]
            return (
              <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={label}>{l === 'de' ? 'Deutsch' : 'English'}</div>
                <select
                  data-eleven-voice={l}
                  value={chosen?.id ?? ''}
                  disabled={!list}
                  onChange={(e) => {
                    const v = options.find((x) => x.id === e.target.value)
                    const next = { ...picked }
                    if (v) next[l] = { id: v.id, name: v.name }
                    else delete next[l]
                    onVoices(next)
                  }}
                  style={field}
                >
                  {!list ? <option value={chosen?.id ?? ''}>{chosen?.name ?? t('Loading the voices…')}</option> : null}
                  {list && chosen && !options.some((v) => v.id === chosen.id) ? <option value={chosen.id}>{chosen.name}</option> : null}
                  {list && !chosen ? <option value="">{t('Pick a voice')}</option> : null}
                  {options.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.about ? ` · ${v.about}` : ''}
                      {v.category && v.category !== 'premade' ? ` · ${t('yours')}` : ''}
                    </option>
                  ))}
                </select>
                <div
                  className="hoverable"
                  data-eleven-try={l}
                  style={{ ...button, opacity: chosen ? 1 : 0.4, pointerEvents: chosen ? 'auto' : 'none' }}
                  onClick={() =>
                    startReading({
                      target: { kind: 'note', path: '' },
                      title: t('A line, to hear the voice'),
                      segments: [{ text: SAMPLE[l], at: null, lang: l }]
                    })
                  }
                >
                  {t('Try')}
                </div>
              </div>
            )
          })
        : null}

      {key?.kept ? (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ ...label, paddingTop: 6 }}>{t('Model')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="seg-t" style={{ display: 'flex', alignItems: 'center' }}>
              {ELEVEN_MODELS.map((m, i, all) => {
                const on = model === m
                return (
                  <div className="seg-i" data-seg-on={on ? '1' : '0'}
                    key={m}
                    data-eleven-model={m}
                    data-on={on ? '1' : '0'}
                    onClick={() => onModel(m)}
                    style={{
                      height: 26,
                      padding: '0 10px',
                      display: 'flex',
                      alignItems: 'center',
                      border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                      borderRightWidth: i === all.length - 1 ? 1 : 0,
                      borderRadius: i === 0 ? '6px 0 0 6px' : i === all.length - 1 ? '0 6px 6px 0' : 0,
                      background: on ? 'var(--ink)' : 'transparent',
                      color: on ? 'var(--onInk)' : 'var(--ink3)',
                      cursor: 'pointer',
                      font: '500 9.5px var(--mono)',
                      letterSpacing: '.05em',
                      textTransform: 'uppercase'
                    }}
                  >
                    {MODEL_NAMES[m]}
                  </div>
                )
              })}
            </div>
            <div style={note}>{t(MODEL_WHY[(ELEVEN_MODELS as readonly string[]).includes(model) ? (model as ElevenModel) : 'eleven_multilingual_v2'])}</div>
          </div>
        </div>
      ) : null}

      {speed}

      <div style={note}>
        {t(
          'Each line read is sent to ElevenLabs — its words and a little of the lines either side, nothing else — and counts against your account’s characters. A line heard once is kept on this Mac and plays from there after. Without a key nothing is sent. The voice never changes in the middle of a reading: a line ElevenLabs cannot say pauses it and says why.'
        )}{' '}
        <span
          className="hoverable"
          data-eleven-forget-lines="1"
          style={{ textDecoration: 'underline', textDecorationColor: 'var(--rule)', cursor: 'pointer', color: 'var(--ink)' }}
          onClick={() => void window.lanes.voiceForget().then(() => setCleared(true))}
        >
          {cleared ? t('Forgotten.') : t('Forget the lines heard')}
        </span>
      </div>
    </div>
  )
}
