import React, { useEffect, useState } from 'react'
import { k, lang, t } from '@shared/i18n'
import { onlyBasic, pickVoice, SPEEDS, speedLabel, voicesFor, WORTH_DOWNLOADING, type SpeechLang, type VoiceLike } from '@shared/speech'
import {
  clearTrouble,
  localVoices,
  readerState,
  sameTarget,
  skipReading,
  startReading,
  stopReading,
  toggleReading,
  useReader,
  voicesReady,
  type ReadJob,
  type ReadTarget
} from '../lib/reader'
import { showReading } from '../lib/readerMarks'
import { ElevenSettings, TROUBLE_SHORT } from './ElevenSettings'
import type { ElevenModel } from '@shared/eleven'
import { usePaper } from '../lib/skin'
import { PIcon } from './PaperIcon'

/**
 * THE STATUS BAR, WHILE SOMETHING IS READ ALOUD.
 *
 * The bar under the window says what is being read and holds what a player
 * holds: the way back to it, back a paragraph, pause, on a paragraph, the
 * speed, stop. It takes the bar's whole line while the reading lasts — the
 * counts it otherwise shows are a glance you can wait for — and gives it back
 * when the reading ends.
 *
 * Its own component, reading the reader itself, so a new paragraph re-renders
 * this line and nothing above it.
 */

const G = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
}

function Glyph({ d, fill }: { d: string; fill?: boolean }): React.JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" {...G} strokeWidth="1.3" fill={fill ? 'currentColor' : 'none'}>
      <path d={d} />
    </svg>
  )
}

const PREV = 'M10.6 3.4 L5.4 7 L10.6 10.6 Z M3.4 3.2 V10.8'
const NEXT = 'M3.4 3.4 L8.6 7 L3.4 10.6 Z M10.6 3.2 V10.8'
const PLAY = 'M4.4 2.9 L11 7 L4.4 11.1 Z'
const PAUSE = 'M4.9 3.2 V10.8 M9.1 3.2 V10.8'
const STOP = 'M3.6 3.6l6.8 6.8M10.4 3.6l-6.8 6.8'
/** A ring with a dot and four ticks: where you are, as a map says it. */
const LOCATE =
  'M2.9 7a4.1 4.1 0 1 0 8.2 0a4.1 4.1 0 1 0 -8.2 0 M7 .9v1.6 M7 11.5v1.6 M.9 7h1.6 M11.5 7h1.6 M7 6.4a.6.6 0 1 0 0 1.2a.6.6 0 1 0 0 -1.2'

function Control({
  title,
  onClick,
  mark,
  children
}: {
  title: string
  onClick: () => void
  mark: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      role="button"
      title={title}
      data-reading-control={mark}
      className="reading-control"
      onClick={onClick}
      style={{
        height: 22,
        minWidth: 22,
        padding: '0 4px',
        borderRadius: 6,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flex: 'none',
        color: 'var(--ink3)'
      }}
    >
      {children}
    </div>
  )
}

/**
 * Three bars — the wordmark's own — that rise and fall while a voice is
 * speaking and stand still on a pause.
 */
function Voice({ on }: { on: boolean }): React.JSX.Element {
  return (
    <div data-reading-voice={on ? 'on' : 'off'} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 11, flex: 'none' }}>
      {[7, 11, 9].map((h, i) => (
        <div
          key={i}
          className={on ? 'reading-bar' : undefined}
          style={{
            width: 2.5,
            height: h,
            borderRadius: 1,
            background: i === 1 ? 'var(--ink)' : 'var(--faint)',
            animationDelay: `${i * 0.18}s`
          }}
        />
      ))}
    </div>
  )
}

export function ReadingBar({
  onGo,
  onRate
}: {
  /** The title: the note or thread being read, brought in front. */
  onGo: (target: ReadTarget) => void
  /** The speed, kept: Settings has the same one. */
  onRate: (rate: number) => void
}): React.JSX.Element | null {
  const r = useReader()
  const job = r.job
  if (!job) return null
  const playing = r.status === 'playing'
  const count = job.segments.length
  const where = r.loading
    ? t('getting the voice…')
    : r.waiting
      ? t('waiting for the reply')
      : count > 1 && r.at >= 0
        ? t('{n} of {all}', { n: r.at + 1, all: count })
        : ''
  // From the reader as it is at the click, not as it was drawn: two clicks
  // between two drawings are two steps.
  const nextRate = (): number => {
    const now = readerState().rate
    return SPEEDS[(SPEEDS.indexOf(now as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]
  }
  return (
    <div
      data-statusbar="1"
      data-reading={r.status}
      style={{
        height: 30,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 8px 0 14px',
        borderRadius: 9,
        background: 'var(--card)',
        font: '400 11px var(--sans)',
        color: 'var(--mute)'
      }}
    >
      <Voice on={playing && !r.waiting && !r.loading} />
      <div style={{ flex: 'none', color: 'var(--ink3)' }}>{playing ? t('Reading aloud') : t('Paused')}</div>
      <div
        data-reading-title="1"
        title={t('Show where it is reading')}
        onClick={() => {
          onGo(job.target)
          showReading()
        }}
        style={{
          minWidth: 0,
          flex: '0 1 auto',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          color: 'var(--ink)',
          cursor: 'pointer'
        }}
      >
        {job.title || t('Untitled')}
      </div>
      {where ? (
        <div data-reading-where="1" style={{ flex: 'none', whiteSpace: 'nowrap' }}>
          {where}
        </div>
      ) : null}
      {/* ElevenLabs could not say the line, and the reading paused on it: why, in a few words. */}
      {r.notice ? (
        <div
          data-reading-notice={r.notice}
          data-reading-notice-detail={r.noticeDetail ?? undefined}
          title={r.noticeDetail ? `${t('ElevenLabs answered: {what}', { what: r.noticeDetail })}\n${t('Settings → Interface → Read aloud')}` : t('Settings → Interface → Read aloud')}
          style={{ minWidth: 0, flex: '0 1 auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--ink3)' }}
        >
          {t('ElevenLabs: {why} · play tries again', { why: t(TROUBLE_SHORT[r.notice] ?? TROUBLE_SHORT.failed) })}
        </div>
      ) : null}
      <div style={{ flex: 1 }} />
      {/* Back to the reading, wherever you have gone since: its tab in front,
          its paragraph in view. The title does the same; this says so. */}
      <Control
        title={t('Show where it is reading')}
        mark="show"
        onClick={() => {
          onGo(job.target)
          showReading()
        }}
      >
        <Glyph d={LOCATE} />
      </Control>
      <div style={{ width: 1, height: 12, background: 'var(--rule)', flex: 'none' }} />
      <Control title={t('Back a paragraph')} mark="back" onClick={() => skipReading(-1)}>
        <Glyph d={PREV} />
      </Control>
      <Control title={playing ? t('Pause · ⌥⌘R') : t('Go on · ⌥⌘R')} mark="toggle" onClick={() => toggleReading()}>
        <Glyph d={playing ? PAUSE : PLAY} fill={!playing} />
      </Control>
      <Control title={t('On a paragraph')} mark="next" onClick={() => skipReading(1)}>
        <Glyph d={NEXT} />
      </Control>
      <Control title={t('Speed — click for the next')} mark="speed" onClick={() => onRate(nextRate())}>
        <span style={{ font: '500 10px var(--mono)', letterSpacing: '.02em', minWidth: 26, textAlign: 'center' }}>
          {speedLabel(r.rate, lang())}
        </span>
      </Control>
      <Control title={t('Stop reading · ⌥⌘.')} mark="stop" onClick={() => stopReading()}>
        <Glyph d={STOP} />
      </Control>
    </div>
  )
}

/** Said in the bar when nothing can be read: this window has no speech, or no voice. */
function Trouble(): React.JSX.Element | null {
  const r = useReader()
  useEffect(() => {
    if (!r.trouble) return
    const id = setTimeout(() => clearTrouble(), 6000)
    return () => clearTimeout(id)
  }, [r.trouble])
  if (!r.trouble) return null
  return (
    <div
      data-statusbar="1"
      data-reading="trouble"
      style={{
        height: 30,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 8px 0 14px',
        borderRadius: 9,
        background: 'var(--card)',
        font: '400 11px var(--sans)',
        color: 'var(--ink3)'
      }}
    >
      <div style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {t('Nothing can be read aloud: no voice was found. The Mac’s voices are in System Settings → Accessibility → Read & Speak.')}
      </div>
      <Control title={t('Close')} mark="trouble-close" onClick={() => clearTrouble()}>
        <Glyph d={STOP} />
      </Control>
    </div>
  )
}

/**
 * The bar under the window: the reading while there is one, a word about it
 * when it could not start, and otherwise the bar as it always was.
 */
export function StatusLine({
  bar,
  onGo,
  onRate
}: {
  bar: React.ReactNode
  onGo: (target: ReadTarget) => void
  onRate: (rate: number) => void
}): React.JSX.Element {
  const r = useReader()
  if (r.job) return <ReadingBar onGo={onGo} onRate={onRate} />
  if (r.trouble) return <Trouble />
  return <>{bar}</>
}

/* ---------- the play buttons ---------- */

/**
 * Play, or pause while this is what is being read: the one small sign a note's
 * bar and every message carry. Grey at rest, like the words beside it; ink
 * while it is the reading.
 */
function PlayButton({
  state,
  title,
  className,
  onClick,
  mark
}: {
  state: 'idle' | 'playing' | 'paused'
  title: string
  className: string
  onClick: () => void
  /** The attribute the checks find it by. */
  mark: Record<string, string>
}): React.JSX.Element {
  const paper = usePaper()
  return (
    <div
      role="button"
      aria-label={title}
      title={title}
      className={className}
      data-read-aloud={state}
      {...mark}
      // Kept from the page: pressing it would otherwise take away the very
      // selection it is about to read.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      style={{
        width: 20,
        height: 18,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 4,
        cursor: 'pointer',
        color: state === 'idle' ? 'var(--mute)' : 'var(--ink)'
      }}
    >
      {paper && state !== 'playing' ? (
        <PIcon name="play" size={15} />
      ) : (
        <svg width="10" height="10" viewBox="0 0 14 14" {...G} strokeWidth={state === 'playing' ? 1.7 : 1.3} fill={state === 'playing' ? 'none' : 'currentColor'}>
          <path d={state === 'playing' ? PAUSE : PLAY} />
        </svg>
      )}
    </div>
  )
}

/**
 * A note's play button, in its bar beside `pdf`: the note, or the words
 * selected in it. Pressed again it pauses and goes on, as ⌥⌘R does; the status
 * bar holds the rest. Its own component, reading the reader itself, so the
 * note is not drawn again for each paragraph read.
 */
export function NoteReadButton({
  path,
  selected,
  read
}: {
  path: string
  /** Words are selected in the note: it reads those. */
  selected: boolean
  read: () => { job: ReadJob; start: number } | null
}): React.JSX.Element {
  const r = useReader()
  const here = r.job && sameTarget(r.job.target, { kind: 'note', path }) ? r.status : 'idle'
  return (
    <PlayButton
      state={here}
      className="note-copy"
      mark={{ 'data-read-note': '1' }}
      title={
        here === 'idle'
          ? selected
            ? t('Read the selected words aloud · ⌥⌘R')
            : t('Read this note aloud · ⌥⌘R')
          : t('Pause or go on · ⌥⌘R')
      }
      onClick={() => {
        if (here !== 'idle') {
          toggleReading()
          return
        }
        const offer = read()
        if (offer) startReading(offer.job, offer.start)
      }}
    />
  )
}

/**
 * A message's play button, on its row beside `copy`: reads from this message
 * to the end of the thread. While the reading is in this message it pauses
 * and goes on instead.
 */
export function MessageReadButton({
  chat,
  at,
  read
}: {
  /** The thread's tab, as the reading names it. */
  chat: string
  /** The message's place in the thread. */
  at: number
  read: () => void
}): React.JSX.Element {
  const r = useReader()
  const seg = r.job && sameTarget(r.job.target, { kind: 'chat', id: chat }) ? r.job.segments[r.at] : undefined
  const here = seg?.at && 'msg' in seg.at && seg.at.msg === at ? r.status : 'idle'
  return (
    <PlayButton
      state={here}
      className="msg-action"
      mark={{ 'data-read-from': '1' }}
      title={here === 'idle' ? t('Read aloud from this message on · ⌥⌘R reads the latest reply') : t('Pause or go on · ⌥⌘R')}
      onClick={() => (here === 'idle' ? read() : toggleReading())}
    />
  )
}

/* ---------- Settings → Interface → Read aloud ---------- */

const SAMPLE: Record<SpeechLang, string> = {
  en: 'This is how a note sounds in this voice.',
  de: 'So klingt eine Notiz in dieser Stimme.'
}

/** A voice's name as the Mac gives it, without the language Chromium adds in brackets. */
function voiceName(v: VoiceLike): string {
  return v.name.replace(/\s*\((?:[^()]*\([^()]*\))*[^()]*\)\s*$/, (m) => (/premium|enhanced|erweitert|verbessert|optimiert/i.test(m) ? m : '')).trim() || v.name
}

/**
 * The voice for each language and the speed. "Automatic" is the best voice
 * of that language the Mac has (`pickVoice`), named, so it is plain which one
 * that is; *Try* reads a line in it.
 */
export function ReadAloudSettings({
  voices: picked,
  rate,
  onVoice,
  onRate,
  engine,
  eleven,
  onEngine,
  onElevenVoices,
  onElevenModel
}: {
  voices: Partial<Record<SpeechLang, string>>
  rate: number
  onVoice: (lang: SpeechLang, voiceURI: string | null) => void
  onRate: (rate: number) => void
  /** Who reads: the Mac's voices, or ElevenLabs' (ElevenSettings.tsx). */
  engine: 'mac' | 'elevenlabs'
  eleven: { voices: Partial<Record<SpeechLang, { id: string; name: string }>>; model: string }
  onEngine: (engine: 'mac' | 'elevenlabs') => void
  onElevenVoices: (next: Partial<Record<SpeechLang, { id: string; name: string }>>) => void
  onElevenModel: (model: ElevenModel) => void
}): React.JSX.Element {
  const [voices, setVoices] = useState<VoiceLike[]>(() => localVoices())
  useEffect(() => {
    let live = true
    void voicesReady().then((v) => live && setVoices(v))
    const s = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
    const again = (): void => setVoices(localVoices())
    s?.addEventListener?.('voiceschanged', again)
    // Back from System Settings with a voice downloaded: asked again.
    window.addEventListener('focus', again)
    return () => {
      live = false
      s?.removeEventListener?.('voiceschanged', again)
      window.removeEventListener('focus', again)
    }
  }, [])
  const prefer = navigator.languages
  // The window's own language first.
  const langs: SpeechLang[] = lang() === 'de' ? ['de', 'en'] : ['en', 'de']
  // The languages the Mac has only its small voices for: why it sounds thin.
  const thin = voices.length ? langs.filter((l) => onlyBasic(voices, l, prefer)) : []
  const getVoices = (): void => void window.lanes.openSpokenContent()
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
  const speed = (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 88, flex: 'none', font: '500 11.5px var(--sans)', color: 'var(--ink)' }}>{t('Speed')}</div>
        <div className="seg-t" style={{ display: 'flex', alignItems: 'center' }}>
          {SPEEDS.map((sp, i, all) => {
            const on = rate === sp
            return (
              <div className="seg-i" data-seg-on={on ? '1' : '0'}
                key={sp}
                data-speech-rate={sp}
                data-on={on ? '1' : '0'}
                onClick={() => onRate(sp)}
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
                  letterSpacing: '.05em'
                }}
              >
                {speedLabel(sp, lang())}
              </div>
            )
          })}
        </div>
      </div>
  )
  const engines: ['mac' | 'elevenlabs', string][] = [
    ['mac', k('The Mac')],
    ['elevenlabs', 'ElevenLabs']
  ]
  return (
    <div data-read-aloud-settings="1" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 88, flex: 'none', font: '500 11.5px var(--sans)', color: 'var(--ink)' }}>{t('Voices')}</div>
        <div className="seg-t" style={{ display: 'flex', alignItems: 'center' }}>
          {engines.map(([e, name], i, all) => {
            const on = engine === e
            return (
              <div className="seg-i" data-seg-on={on ? '1' : '0'}
                key={e}
                data-speech-engine={e}
                data-on={on ? '1' : '0'}
                onClick={() => onEngine(e)}
                style={{
                  height: 26,
                  padding: '0 12px',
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
                {name === 'ElevenLabs' ? name : t(name)}
              </div>
            )
          })}
        </div>
      </div>
      {engine === 'elevenlabs' ? (
        <ElevenSettings voices={eleven.voices} model={eleven.model} onVoices={onElevenVoices} onModel={onElevenModel} speed={speed} />
      ) : (
        <>
          {voices.length ? (
            langs.map((l) => {
              const list = voicesFor(voices, l, prefer)
              const auto = pickVoice(voices, l, null, prefer)
              const chosen = picked[l] && voices.some((v) => v.voiceURI === picked[l]) ? picked[l] : ''
              return (
                <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 88, flex: 'none', font: '500 11.5px var(--sans)', color: 'var(--ink)' }}>
                    {l === 'de' ? 'Deutsch' : 'English'}
                  </div>
                  <select
                    data-speech-voice={l}
                    value={chosen}
                    onChange={(e) => onVoice(l, e.target.value || null)}
                    style={field}
                  >
                    <option value="">
                      {auto ? t('Automatic — {voice}', { voice: voiceName(auto) }) : t('Automatic')}
                    </option>
                    {list.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {voiceName(v)} · {v.lang}
                      </option>
                    ))}
                  </select>
                  <div
                    className="hoverable"
                    data-speech-try={l}
                    onClick={() =>
                      startReading({
                        target: { kind: 'note', path: '' },
                        title: t('A line, to hear the voice'),
                        segments: [{ text: SAMPLE[l], at: null, lang: l }]
                      })
                    }
                    style={button}
                  >
                    {t('Try')}
                  </div>
                </div>
              )
            })
          ) : (
            <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink)' }}>
              {t('No voices were found on this computer.')}
            </div>
          )}
          {speed}
          {thin.length ? (
            <div
              data-speech-better={thin.join(',')}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 12px',
                border: '1px solid var(--rule)',
                borderRadius: 8,
                maxWidth: 440,
                font: '400 11px/1.5 var(--sans)',
                color: 'var(--ink)'
              }}
            >
              <div>
                {t('This Mac has only its small built-in voices, which is why reading aloud sounds thin. Apple’s Premium voices are free and sound far more natural.')}
              </div>
              <div style={{ color: 'var(--ink3)' }}>
                {t('In Read & Speak (Spoken Content before macOS 26), click ⓘ next to System voice, pick the language on the left, then a voice — {names} — and download its Premium version. Then quit and reopen Lanes: Automatic picks it.', {
                  names: thin.map((l) => `${WORTH_DOWNLOADING[l].slice(0, 2).join(', ')} (${l === 'de' ? 'Deutsch' : 'English'})`).join(' · ')
                })}
              </div>
              <div style={{ display: 'flex' }}>
                <div className="hoverable" data-speech-get-voices="1" onClick={getVoices} style={button}>
                  {t('Open voice settings')}
                </div>
              </div>
            </div>
          ) : null}
          <div style={{ font: '400 10.5px/1.5 var(--sans)', color: 'var(--ink3)', maxWidth: 440 }}>
            {t(
              'Notes and threads are read in the Mac’s own voices, on this Mac: nothing is sent anywhere. Each is read in the voice of its language, German or English.'
            )}{' '}
            {thin.length ? null : (
              <span
                className="hoverable"
                data-speech-more-voices="1"
                onClick={getVoices}
                style={{ textDecoration: 'underline', textDecorationColor: 'var(--rule)', cursor: 'pointer', color: 'var(--ink)' }}
              >
                {t('More voices in System Settings')}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
