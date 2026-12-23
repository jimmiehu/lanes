import React, { useState } from 'react'
import { t } from '@shared/i18n'
import { usePaper } from '../lib/skin'
import { PIcon, TTIcon } from './PaperIcon'

/**
 * The pane head, inside the measure: ONE LINE — a kind label, where the thing
 * lives and the meta that describes it — and the title under it.
 *
 * The meta IS the control. Clicking the words that describe the thing opens
 * the facts behind it — there is no separate button, because a button would be
 * a second thing saying what the words already say. It used to be a line of
 * its own under the title; it sits on the kind's line now, so the head is two
 * lines instead of three (Simon, 9 Dec 2026: the rows above the content took
 * too much of the pane).
 *
 * An artifact draws no title at all (`noTitle`): its tab says it, and its page
 * says it again in its own type. Its head is that one line, with the page's own
 * words — comment, show in Finder, open as text — at the line's end (`tail`).
 *
 * With the bars folded away (`bare`, ⌥0) only the title is left: a note's
 * title is the note's own first line, and in WRITE you type into it.
 */

export interface Fact {
  label: string
  value: string
  /** A proportion, drawn as a 78px track with a mono figure beside it. */
  bar?: number
  /**
   * Shown whole, in mono, and selectable: a name the machine knows the thing by
   * rather than a description of it. Cut to one line like the rest, a filename
   * lost exactly the part that tells it from its neighbours.
   */
  whole?: boolean
  /**
   * Something to do about it, said at the row's end: the Comments row's `go
   * through`. One that throws something away asks first, under the facts, and
   * the answer that keeps it is the one focused: esc keeps it too.
   */
  action?: { label: string; run: () => void; ask?: { question: string; yes: string } }
}

export interface LinkRow {
  /** The 44px mono column: a lane for a thread, NOTE, TASK. */
  kind: string
  title: string
  meta: string
  /** `newTab` is the ⌘ on the click, the same one a wikilink in the body takes. */
  onOpen: (newTab: boolean) => void
  /** The right-click a row of the rail takes for the same note or thread. */
  onMenu?: (e: React.MouseEvent) => void
}

interface Props {
  /**
   * The bars folded away (⌥0): the title alone, no line above it, no details.
   * A note's title is part of the note; the rest is chrome.
   */
  bare?: boolean
  /** An artifact: no title under the line — its tab and its page both say it. */
  noTitle?: boolean
  /** What the line ends with before its signs: an artifact's own words, comment, show in Finder, open as text. */
  tail?: React.ReactNode
  /** THREAD or NOTE — 9px mono, tracked. Ink for a thread, mute for a note. */
  kindLabel: string
  isNote: boolean
  /** The lane a thread belongs to, or the folder a note lives in. */
  place: string
  showPlace: boolean
  /** Notes only: the place is a control, and this is what it opens. */
  onMove?: (() => void) | null
  title: string
  /**
   * A note in WRITE: the title is a field, not a label. See `TitleField`.
   * Absent everywhere else — a thread's title and READ's are what they were.
   */
  titleEdit?: TitleEdit
  /** "8 turns · waiting on you · 4m ago" */
  meta: string
  detailsOpen: boolean
  onToggleDetails: () => void
  facts: Fact[]
  linksLabel: string
  links: LinkRow[]
  canBack: boolean
  canForward: boolean
  onBack: () => void
  onForward: () => void
  starred: boolean
  onToggleStar: () => void
  /** False for what Lanes keeps no star or name of its own for — an artifact. */
  starrable?: boolean
  renamable?: boolean
  /** Pane B's ✕. Splitting moved to the top bar, so pane A has no action. */
  onAction: (() => void) | null
  /**
   * Threads only: Continue on phone — opens the thread to the Claude app on
   * the phone, or, once it is, says so. Absent where it cannot be: a thread
   * another process holds is on the phone through that one already.
   */
  phone?: { on: boolean; onClick: () => void } | null
  renaming: boolean
  onStartRename: () => void
  onRename: (next: string) => void
  onCancelRename: () => void
}

export function Caret({ dir }: { dir: 'back' | 'forward' }): React.JSX.Element {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 14 14"
      fill="none"
      stroke="var(--mute)"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={dir === 'back' ? 'M8.4 3.2L4.6 7l3.8 3.8' : 'M5.6 3.2L9.4 7l-3.8 3.8'} />
    </svg>
  )
}

/**
 * Continue on phone, as a sign in a thread's head and in its compact bar —
 * the same place in both, before the star. Drawn filled while the thread is
 * open to the phone; a click either way flips it.
 */
export function PhoneButton({ on, onClick, where = 'head' }: { on: boolean; onClick: () => void; where?: 'head' | 'bar' }): React.JSX.Element {
  const paper = usePaper()
  return (
    <HeadButton
      title={on ? t('On your phone too · click to turn it off') : t('Continue on your phone · opens this thread to the Claude app there')}
      onClick={onClick}
      marks={where === 'head' ? { 'data-head-phone': on ? 'on' : 'off' } : { 'data-bar-phone': on ? 'on' : 'off' }}
    >
      {paper ? <PIcon name="phone" size={15} style={{ color: on ? 'var(--ink)' : 'var(--mute)' }} /> : null}
      <svg
        display={paper ? 'none' : undefined}
        width="9"
        height="13"
        viewBox="0 0 9 13"
        fill={on ? 'var(--ink)' : 'none'}
        stroke={on ? 'var(--ink)' : 'var(--mute)'}
        strokeWidth="1.15"
        aria-hidden="true"
      >
        <rect x="0.6" y="0.6" width="7.8" height="11.8" rx="1.8" />
        <path d="M3.4 10.1h2.2" strokeLinecap="round" stroke={on ? 'var(--sheet)' : 'var(--mute)'} />
      </svg>
    </HeadButton>
  )
}

export function HeadButton({
  title,
  onClick,
  marks,
  children
}: {
  title: string
  onClick: () => void
  /** `data-` attributes for the checks to find it by. */
  marks?: Record<`data-${string}`, string>
  children: React.ReactNode
}): React.JSX.Element {
  const [hov, setHov] = useState(false)
  const paper = usePaper()
  return (
    <div
      {...marks}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={title}
      style={{
        width: paper ? 26 : 20,
        height: paper ? 26 : 20,
        borderRadius: paper ? 7 : 6,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flex: 'none',
        background: hov ? 'var(--hov)' : 'transparent'
      }}
    >
      {children}
    </div>
  )
}

export default function PaneHeader(p: Props): React.JSX.Element {
  const paper = usePaper()
  const title = p.renaming ? (
    <RenameField title={p.title} onRename={p.onRename} onCancel={p.onCancelRename} />
  ) : p.titleEdit ? (
    <TitleField key={p.titleEdit.id} {...p.titleEdit} />
  ) : (
    <div
      onDoubleClick={p.renamable === false ? undefined : p.onStartRename}
      title={p.renamable === false ? undefined : t('Double-click to rename')}
      style={{
        font: 'var(--headTitle, 600 21px var(--sans))',
        letterSpacing: '-.022em',
        lineHeight: 1.24,
        color: 'var(--ink)',
        textWrap: 'pretty'
      }}
    >
      {p.title}
    </div>
  )
  if (p.bare)
    return (
      // The title alone, and still the head the compact bar watches for.
      <div data-find-skip="1" data-head-bare="1" style={{ display: 'flex', flexDirection: 'column' }}>
        <div data-head="1">{title}</div>
      </div>
    )
  return (
    // data-find-skip: the head is chrome. ⌘F searches the document, and now
    // that the head scrolls inside the same scrollport it would otherwise match
    // the title and the meta line too.
    <div data-find-skip="1" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div data-head="1" style={{ display: 'flex', flexDirection: 'column', gap: p.noTitle ? 0 : 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 20 }}>
          {paper ? null : (
          <div
            style={{
              font: '600 9px var(--mono)',
              letterSpacing: '.17em',
              color: p.isNote ? 'var(--mute)' : 'var(--ink)',
              flex: 'none'
            }}
          >
            {p.kindLabel}
          </div>
          )}
          {paper && p.showPlace && p.place ? <TTIcon name="folder" size={15} /> : null}
          {p.showPlace && p.place ? (
            /* A note's place is also where it LIVES, so it is the control for
               moving it: the folder is the fact and the fact is the button. A
               thread's lane is not a folder, so it stays a label. */
            <div
              data-place={p.onMove ? 'move' : 'label'}
              onClick={p.onMove ?? undefined}
              className={p.onMove ? 'head-place' : undefined}
              title={p.onMove ? t('Move this note') : undefined}
              style={{
                font: paper ? '500 12px var(--sans)' : '400 10.5px var(--sans)',
                color: paper ? 'var(--ink2)' : 'var(--mute)',
                flex: '0 1 auto',
                minWidth: 0,
                maxWidth: '40%',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                cursor: p.onMove ? 'pointer' : 'default',
                padding: p.onMove ? '1px 5px' : 0,
                margin: p.onMove ? '0 -5px' : 0,
                borderRadius: 5
              }}
            >
              {p.place}
            </div>
          ) : null}
          {p.meta ? (
            <div
              data-meta="1"
              onClick={p.onToggleDetails}
              title={t('Details')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
                flex: '0 1 auto',
                minWidth: 0
              }}
            >
              <div
                style={{
                  font: paper ? '400 12px var(--sans)' : '400 11px var(--sans)',
                  color: paper ? 'var(--mute)' : 'var(--ink3)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  minWidth: 0
                }}
              >
                {p.meta}
              </div>
              <svg
                width="9"
                height="9"
                viewBox="0 0 14 14"
                fill="none"
                stroke="var(--faint)"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ flex: 'none', transform: `rotate(${p.detailsOpen ? 180 : 0}deg)` }}
              >
                <path d="M3 5.5l4 4 4-4" />
              </svg>
            </div>
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }} />
          {p.tail}
          {/* The tab's own trail: a note followed out of by a link comes back
              this way, as a thread does. The compact bar carries the same two. */}
          {p.canBack ? (
            <HeadButton title={t('Back · ⌘[')} onClick={p.onBack}>
              <Caret dir="back" />
            </HeadButton>
          ) : null}
          {p.canForward ? (
            <HeadButton title={t('Forward · ⌘]')} onClick={p.onForward}>
              <Caret dir="forward" />
            </HeadButton>
          ) : null}
          {p.phone ? <PhoneButton {...p.phone} /> : null}
          {p.starrable === false ? null : (
          <HeadButton
            title={p.starred ? t('Unstar') : t('Star — keep it in the rail')}
            onClick={p.onToggleStar}
            marks={{ 'data-head-star': p.starred ? '1' : '0' }}
          >
            {paper ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill={p.starred ? 'var(--ink2)' : 'none'} stroke={p.starred ? 'var(--ink2)' : 'var(--mute)'} strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3.8l2.5 5.1l5.6.8l-4.05 3.95l.95 5.6L12 16.6l-5 2.65l.95-5.6L3.9 9.7l5.6-.8z" />
              </svg>
            ) : (
            <svg
              width="12"
              height="12"
              viewBox="0 0 14 14"
              fill={p.starred ? 'var(--ink)' : 'none'}
              stroke={p.starred ? 'var(--ink)' : 'var(--mute)'}
              strokeWidth="1.15"
              strokeLinejoin="round"
            >
              <path d="M7 2.1l1.5 3.06 3.38.49-2.44 2.38.57 3.36L7 9.8l-3.01 1.59.57-3.36L2.12 5.65l3.38-.49z" />
            </svg>
            )}
          </HeadButton>
          )}
          {p.onAction ? (
            <HeadButton title={t('Close this pane · ⌘\\')} onClick={p.onAction}>
              {paper ? <PIcon name="x" size={15} style={{ color: 'var(--mute)' }} /> : null}
              <svg
                display={paper ? 'none' : undefined}
                width="12"
                height="12"
                viewBox="0 0 14 14"
                fill="none"
                stroke="var(--mute)"
                strokeWidth="1.4"
                strokeLinecap="round"
              >
                <path d="M3.6 3.6l6.8 6.8M10.4 3.6l-6.8 6.8" />
              </svg>
            </HeadButton>
          ) : null}
        </div>

        {p.noTitle && !p.renaming ? null : title}
      </div>

      {p.detailsOpen ? <DetailsPanel facts={p.facts} label={p.linksLabel} links={p.links} /> : null}
    </div>
  )
}

export interface TitleEdit {
  /**
   * Which note the field is the title of. The field is keyed by it: a field
   * shared across notes kept the old note's words while it had focus, so ⌘N
   * from the title carried one note's name into the next.
   */
  id: string
  /** The `# ` line's text; empty for a note that has not been named. */
  value: string
  /** What the empty field says — "Untitled", or what the note's first line calls it. */
  placeholder: string
  fieldRef: React.MutableRefObject<HTMLDivElement | null>
  /** Every keystroke: the note's title line is rewritten to match. */
  onInput: (text: string) => void
  /** ↵, ↓ or ⇥: the caret goes on into the words. */
  onDown: () => void
  /** esc: out of WRITE, as from the words — asking first if the stretch wrote anything. */
  onEscape?: () => void
  /** The title settled — ↵, or a click away. */
  onCommit: (text: string) => void
}

/**
 * A NOTE'S TITLE, WHERE A TITLE IS — AND YOU TYPE INTO IT.
 *
 * In WRITE the head's title is the note's `# ` line, editable where it stands,
 * in the type it always has. Not a double-click away behind a rename field and
 * not repeated as the first line of the document below: said once, in the
 * place it has always been said, so ⌘E between WRITE and READ moves nothing.
 *
 * It is one document with the words under it. ↵, ↓ or ⇥ carries the caret
 * down into them; ↑ or ⌫ at the top of the words brings it back up here. A
 * new note opens with the caret in this field and nothing in it, so the first
 * thing you type names the note, and ↵ starts the note itself.
 *
 * `plaintext-only`: a title is one line of words, and pasting a formatted
 * heading into it must not bring the formatting — or its line breaks.
 */
function TitleField(te: TitleEdit): React.JSX.Element {
  const el = React.useRef<HTMLDivElement | null>(null)
  // Written from outside only while it is not being typed in: a rename from
  // the tab, an undo in the body, a reload from disk. Overwriting it mid-word
  // would put the caret back at the start of the title under your fingers.
  React.useLayoutEffect(() => {
    const node = el.current
    if (!node || document.activeElement === node) return
    if (node.textContent !== te.value) node.textContent = te.value
  }, [te.value])
  const text = (): string => (el.current?.textContent ?? '').replace(/\s+/g, ' ').trim()
  /*
   * Once per settled title. ↵ commits and then carries the caret into the
   * body — which blurs this field, which would commit the same title again,
   * and on an untitled note a commit is a rename: two of them racing each
   * other for one file.
   */
  const settled = React.useRef(te.value.trim())
  React.useEffect(() => {
    if (document.activeElement !== el.current) settled.current = te.value.trim()
  }, [te.value])
  const latest = React.useRef(te)
  latest.current = te
  const commit = (): void => {
    const now = text()
    if (now === settled.current) return
    settled.current = now
    latest.current.onCommit(now)
  }
  // Leaving by any road still settles the title. ⌘1–9 or ⌃⇥ from inside it
  // take the field away without a blur, and a name half-typed into a note that
  // is no longer on screen would otherwise never reach it.
  const commitRef = React.useRef(commit)
  commitRef.current = commit
  React.useEffect(() => () => commitRef.current(), [])
  return (
    <div
      ref={(node) => {
        // Kept past unmounting: the commit on the way out (below) reads the
        // field's words, and React lets go of the node before that runs — so a
        // title left by ⌘1–9 or ⌃⇥ read as empty and never named the note.
        if (node) el.current = node
        te.fieldRef.current = node
      }}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={t('Title')}
      data-note-title="1"
      data-placeholder={te.placeholder}
      spellCheck
      onInput={() => {
        const node = el.current
        if (!node) return
        // A newline can still arrive by paste or drop; a title has none.
        if (/\n/.test(node.textContent ?? '')) node.textContent = (node.textContent ?? '').replace(/\n+/g, ' ')
        // Emptied, it must be EMPTY — the browser leaves a stray <br> behind,
        // and the placeholder only shows on a field with nothing in it.
        if (!(node.textContent ?? '').length && node.childNodes.length) node.replaceChildren()
        te.onInput((node.textContent ?? '').replace(/\s+/g, ' '))
      }}
      onKeyDown={(e) => {
        // Typing here is not a shortcut, for the same reason it is not in the
        // body: the window above has single-key chords.
        const app = e.altKey && (e.code === 'Tab' || e.code === 'Digit1' || e.code === 'Digit2')
        if (!e.metaKey && !e.ctrlKey && !app) e.stopPropagation()
        // Not mid-composition: ↵ there is choosing a word in the input method,
        // not leaving the title.
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && !e.altKey) || e.key === 'ArrowDown') {
          e.preventDefault()
          if (e.key === 'Enter') commit()
          te.onDown()
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          if (te.onEscape) te.onEscape()
          else el.current?.blur()
        }
      }}
      onBlur={(e) => {
        // Only a blur INSIDE the app is a decision. Switching to another app
        // blurs the field too, and naming the file after whatever half a title
        // was there at that moment is not something anybody asked for.
        if (!document.hasFocus()) return
        // Nor is the caret going to the question esc asks: that is a question
        // about these very words, and "keep writing" brings it straight back.
        if ((e.relatedTarget as Element | null)?.closest?.('[data-leave-ask]')) return
        commit()
      }}
      className="note-title"
      style={{
        font: 'var(--headTitle, 600 21px var(--sans))',
        letterSpacing: '-.022em',
        lineHeight: 1.24,
        color: 'var(--ink)',
        textWrap: 'pretty',
        outline: 'none',
        cursor: 'text',
        minHeight: '1.24em'
      }}
    />
  )
}

/**
 * The title, open for editing.
 *
 * IT DOES NOT COMMIT ON THE BLUR THAT OPENS IT. A rename starts from a click —
 * on the menu item, or a double-click on the title — and the tail of that same
 * click lands on whatever is underneath a moment later. Clicking a thing that
 * cannot hold focus moves focus to the body, which blurred this field the
 * instant it appeared: it committed the title unchanged and closed again, so
 * renaming looked like it simply did nothing. A blur inside the opening window
 * is that tail, never a decision, and the field takes its focus back.
 *
 * Everything after that window is a decision: clicking away commits, as it did
 * before, and ↵ and esc are unchanged.
 */
function RenameField({
  title,
  onRename,
  onCancel
}: {
  title: string
  onRename: (next: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const ref = React.useRef<HTMLInputElement>(null)
  const openedAt = React.useRef(Date.now())
  React.useEffect(() => {
    openedAt.current = Date.now()
    const el = ref.current
    if (!el) return
    el.focus()
    // A rename usually replaces rather than appends.
    el.select()
  }, [])
  return (
    <input
      ref={ref}
      data-rename="1"
      defaultValue={title}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') onRename((e.target as HTMLInputElement).value)
        if (e.key === 'Escape') onCancel()
      }}
      onBlur={(e) => {
        if (Date.now() - openedAt.current < 400) {
          // Deferred: a focus() call made while a blur is still being
          // dispatched is discarded, so the field would stay open and empty of
          // focus — open, and unusable without a second click.
          setTimeout(() => ref.current?.focus(), 0)
          return
        }
        onRename(e.target.value)
      }}
      style={{
        font: 'var(--headTitle, 600 21px var(--sans))',
        letterSpacing: '-.022em',
        lineHeight: 1.24,
        color: 'var(--ink)',
        width: '100%',
        background: 'var(--washOn)',
        borderRadius: 2
      }}
    />
  )
}

/**
 * A raised card, not a bordered band — and its padding bleeds past the measure
 * (`margin: 0 -18px`) rather than narrowing the column it belongs to.
 */
export function DetailsPanel({
  facts,
  label,
  links
}: {
  facts: Fact[]
  label: string
  links: LinkRow[]
}): React.JSX.Element {
  // The fact whose action is asking first, if one is.
  const [asking, setAsking] = useState<string | null>(null)
  const ask = facts.find((f) => f.label === asking)?.action
  const paper = usePaper()
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 15,
        padding: '16px 18px 18px',
        margin: '0 -18px',
        borderRadius: paper ? 12 : 9,
        background: paper ? 'var(--raise)' : 'var(--sheet)',
        boxShadow: paper ? '0 0 0 1px var(--edge), var(--sh4)' : 'var(--sh4)',
        animation: 'riseIn .15s ease-out'
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {facts.map((f) => (
          <div
            key={f.label}
            data-fact={f.label}
            style={{
              display: 'flex',
              alignItems: f.whole ? 'flex-start' : 'center',
              gap: 12,
              // A whole value may take a second line, and the row grows with it
              // rather than spilling into the next one. One line of it is the
              // same 24px as every other row: 4 + 16 + 4.
              ...(f.whole ? { minHeight: 24, padding: '4px 0' } : { height: 24 })
            }}
          >
            <div
              style={{
                width: paper ? 108 : 88,
                flex: 'none',
                font: paper ? '400 12px var(--sans)' : '400 11px var(--sans)',
                color: 'var(--mute)',
                ...(f.whole ? { lineHeight: '16px' } : {})
              }}
            >
              {t(f.label)}
            </div>
            {f.whole ? (
              <div
                data-fact-value="1"
                style={{
                  flex: 1,
                  minWidth: 0,
                  font: '400 11px/16px var(--mono)',
                  color: 'var(--ink)',
                  overflowWrap: 'anywhere',
                  userSelect: 'text',
                  cursor: 'text'
                }}
              >
                {f.value}
              </div>
            ) : f.bar === undefined ? (
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10
                }}
              >
                <div
                  style={{
                    minWidth: 0,
                    font: paper ? '400 12.5px var(--sans)' : '400 11.5px var(--sans)',
                    color: 'var(--ink)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {f.value}
                </div>
                {f.action ? (
                  <div
                    data-fact-action={f.label}
                    className="note-copy"
                    onClick={f.action.ask ? () => setAsking(f.label) : f.action.run}
                    style={{ flex: 'none', cursor: 'pointer', font: '400 11px var(--sans)' }}
                  >
                    {t(f.action.label)}
                  </div>
                ) : null}
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 78,
                    height: 3,
                    borderRadius: 2,
                    background: 'var(--chip)',
                    overflow: 'hidden',
                    flex: 'none'
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(0, Math.round(f.bar * 100)))}%`,
                      height: '100%',
                      background: paper ? 'var(--ink2)' : 'var(--ink)'
                    }}
                  />
                </div>
                <div
                  style={{
                    font: '400 11px var(--mono)',
                    color: 'var(--ink)',
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {f.value}
                </div>
              </div>
            )}
          </div>
        ))}
        {ask?.ask ? (
          <div
            data-fact-ask={asking}
            role="alertdialog"
            aria-label={ask.ask.question}
            className="cmt-ask fact-ask"
            onKeyDown={(e) => {
              // Its own keys: esc keeps what it asked about, and goes no further.
              e.stopPropagation()
              if (e.key === 'Escape') {
                e.preventDefault()
                setAsking(null)
              }
            }}
          >
            <span>{ask.ask.question}</span>
            <span style={{ flex: 1 }} />
            <button type="button" autoFocus data-fact-keep="1" onClick={() => setAsking(null)}>
              {t('Keep')}
            </button>
            <button
              type="button"
              data-fact-yes="1"
              className="cmt-discard"
              onClick={() => {
                setAsking(null)
                ask.run()
              }}
            >
              {ask.ask.yes}
            </button>
          </div>
        ) : null}
      </div>

      {links.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div
            style={{
              font: '600 8.5px var(--mono)',
              letterSpacing: '.16em',
              color: 'var(--mute)'
            }}
          >
            {label}
          </div>
          {links.map((l, i) => (
            <LinkRowView key={`${l.kind}:${l.title}:${i}`} row={l} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function LinkRowView({ row }: { row: LinkRow }): React.JSX.Element {
  const [hov, setHov] = useState(false)
  const paper = usePaper()
  if (paper) {
    // Paper says the kind with its icon: a note, a comment, else a thread.
    const comment = row.kind === 'LOOSE' || row.kind === 'SENT' || row.kind === 'OPEN'
    return (
      <div
        data-link-row="1"
        onClick={(e) => row.onOpen(e.metaKey || e.ctrlKey)}
        onContextMenu={row.onMenu}
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        title={row.title}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '5px 8px',
          margin: '0 -8px',
          borderRadius: 7,
          cursor: 'pointer',
          background: hov ? 'var(--hov)' : 'transparent'
        }}
      >
        {comment ? (
          <span style={{ color: 'var(--ink3)', display: 'flex', flex: 'none' }}>
            <PIcon name="comment" size={16} />
          </span>
        ) : (
          <TTIcon name={row.kind === 'NOTE' ? 'note' : 'thread'} size={16} style={{ flex: 'none' }} />
        )}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            font: '400 12.5px var(--sans)',
            color: 'var(--ink)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {row.title}
        </div>
        <div style={{ font: '400 11px var(--sans)', color: 'var(--mute)', flex: 'none' }}>{row.meta}</div>
      </div>
    )
  }
  return (
    <div
      data-link-row="1"
      onClick={(e) => row.onOpen(e.metaKey || e.ctrlKey)}
      onContextMenu={row.onMenu}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={row.title}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '5px 8px',
        margin: '0 -8px',
        borderRadius: 7,
        cursor: 'pointer',
        background: hov ? 'var(--hov)' : 'transparent'
      }}
    >
      <div
        style={{
          font: '600 8.5px var(--mono)',
          letterSpacing: '.13em',
          color: 'var(--mute)',
          width: 44,
          flex: 'none',
          whiteSpace: 'nowrap',
          overflow: 'hidden'
        }}
      >
        {t(row.kind)}
      </div>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          font: '400 12px var(--sans)',
          color: 'var(--ink2)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}
      >
        {row.title}
      </div>
      <div style={{ font: '400 9px var(--mono)', color: 'var(--mute)', flex: 'none' }}>
        {row.meta}
      </div>
    </div>
  )
}
