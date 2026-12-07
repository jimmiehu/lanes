import { useLayoutEffect, useRef, useState } from 'react'
import type { LaneDef, LaneId } from '@shared/types'
import { laneLabel } from '@shared/lanes'
import { t } from '@shared/i18n'
import { useCopied } from '../lib/useCopied'

export interface CtxTarget {
  kind: 'chat' | 'note'
  id: string
  title: string
  x: number
  y: number
}

interface Props {
  ctx: CtxTarget
  split: boolean
  /** None is an answer: the menu then offers no move. */
  lanes: LaneDef[]
  /** The chat's current lane, so the menu can tick it. */
  currentLane: LaneId | null
  /** Starred, the one word for the one store. */
  marked: boolean
  /** Open it where its kind belongs, reusing the current tab. */
  onOpen: () => void
  /** Same target, in a tab of its own. */
  onOpenNewTab: () => void
  /** Chats only — a note's name is its file's. */
  onRename: (() => void) | null
  onMoveLane: (lane: LaneId) => void
  onToggleMark: () => void
  /** Notes only — starts a chat attached to this note, in the focused pane. */
  onNewChat: () => void
  /** Notes only — a note is a file, and sometimes the file is the point. */
  onReveal: () => void
  /** The note as a PDF, drawn the way READ draws it. Opens a save panel. */
  onExportPdf: () => void
  /** Notes only — the file, its heading and every wikilink aimed at it. */
  onRenameNote: () => void
  onMoveNote: () => void
  /** Notes only — to the system Trash, where it can be got back. */
  onTrashNote: () => void
  /**
   * Notes only — the note handed on: its file, whole (`path`), or the
   * `[[link]]` the editor would write for it (`link`). Answers whether it
   * reached the clipboard.
   */
  onCopy: (as: 'path' | 'link') => Promise<boolean>
  onClose: () => void
}

const Item = ({
  children,
  onClick,
  hint,
  color = 'var(--ink)',
  pad = '6px 11px',
  copy
}: {
  children: React.ReactNode
  onClick: () => void
  hint?: string
  color?: string
  pad?: string
  /** A copy row: what it copies, and whether it just did. */
  copy?: { as: string; done: boolean }
}): React.JSX.Element => (
  <div
    onClick={onClick}
    className="ctx-item"
    data-ctx-copy={copy?.as}
    data-copied={copy?.done ? '1' : undefined}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: pad,
      cursor: 'pointer',
      font: '500 11.5px var(--sans)',
      color
    }}
  >
    <div style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap' }}>{children}</div>
    {hint ? (
      <div style={{ font: '400 9px var(--mono)', color: 'var(--mute)', flex: 'none' }}>{hint}</div>
    ) : null}
  </div>
)

const Rule = (): React.JSX.Element => (
  <div style={{ height: 1, background: 'var(--div2)', margin: '4px 0' }} />
)

export default function ContextMenu(p: Props): React.JSX.Element {
  const { copied, copy } = useCopied(p.onClose)
  /*
   * Folded back inside from its own height, measured, rather than a height
   * guessed where it is opened: a note's menu and a thread's with a dozen
   * lanes are not the same height, and either opened low enough ran off the
   * bottom of the window.
   */
  const box = useRef<HTMLDivElement | null>(null)
  const [top, setTop] = useState(p.ctx.y)
  useLayoutEffect(() => {
    const menu = box.current
    const host = menu?.parentElement
    if (!menu || !host) return
    const room = host.clientHeight - 6
    setTop(p.ctx.y + menu.offsetHeight > room ? Math.max(6, room - menu.offsetHeight) : p.ctx.y)
  }, [p.ctx.y, p.ctx.kind, p.ctx.id])
  return (
    <div
      onClick={p.onClose}
      onContextMenu={(e) => {
        e.preventDefault()
        p.onClose()
      }}
      style={{ position: 'absolute', inset: 0, zIndex: 45 }}
    >
      <div
        ref={box}
        data-ctx-menu="1"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          left: p.ctx.x,
          top,
          width: 208,
          background: 'var(--sheet)',
          borderRadius: 6,
          boxShadow: 'var(--sh4)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          padding: '4px 0'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 11px 6px' }}>
          <div
            style={{
              font: '500 8px var(--mono)',
              letterSpacing: '.12em',
              color: 'var(--mute)',
              border: '1px solid var(--edge)',
              borderRadius: 3,
              padding: '1px 4px',
              flex: 'none'
            }}
          >
            {p.ctx.kind === 'chat' ? t('CHAT') : t('NOTE')}
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              font: '400 9px var(--mono)',
              color: 'var(--mute)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {p.ctx.title}
          </div>
        </div>

        {/*
          One row, not two. Panes are role-assigned now, so there is no pane to
          choose: a thread opens in the thread pane and a note in the note pane,
          whichever of them you asked from. Two rows that did the same thing
          would be the menu lying about what it can do.
        */}
        <Item onClick={() => p.onOpen()} hint={p.ctx.kind === 'note' ? t('note pane') : t('thread pane')}>
          {t('Open')}
        </Item>
        <Item onClick={() => p.onOpenNewTab()} hint={t('new tab')}>
          {t('Open in a new tab')}
        </Item>

        {p.ctx.kind === 'note' ? (
          <>
            <Rule />
            <Item onClick={p.onNewChat}>{t('New thread on this note')}</Item>
            <Rule />
            <Item onClick={p.onRenameNote}>{t('Rename…')}</Item>
            <Item onClick={p.onMoveNote}>{t('Move to…')}</Item>
            <Rule />
            <Item onClick={p.onToggleMark}>{p.marked ? t('Unstar') : t('Star')}</Item>
            <Item onClick={p.onReveal}>{t('Show in Finder')}</Item>
            <Item onClick={p.onExportPdf}>{t('Export as PDF…')}</Item>
            {/* Handed on: the file, whole, for anywhere a path goes; and the
                link the editor's [[ would write, for another note. */}
            <Rule />
            <Item
              onClick={() => copy('path', () => p.onCopy('path'))}
              hint={copied === 'path' ? '✓' : undefined}
              copy={{ as: 'path', done: copied === 'path' }}
            >
              {copied === 'path' ? t('Copied') : t('Copy link to this note')}
            </Item>
            <Item
              onClick={() => copy('link', () => p.onCopy('link'))}
              hint={copied === 'link' ? '✓' : undefined}
              copy={{ as: 'link', done: copied === 'link' }}
            >
              {copied === 'link' ? t('Copied') : t('Copy as a [[link]]')}
            </Item>
            {/* Last, after a rule, and named for where it goes: the Trash is
                recoverable, and saying so is the difference between a delete
                you can undo and one you have to be sure about. */}
            <Rule />
            <Item onClick={p.onTrashNote}>{t('Move to Trash')}</Item>
          </>
        ) : (
          <>
            <Rule />
            {p.onRename ? <Item onClick={p.onRename}>{t('Rename…')}</Item> : null}
            {/* Threads are starrable too now: the Starred card holds both kinds,
                so a menu that offered this only for notes was hiding half the
                store it writes to. */}
            <Item onClick={p.onToggleMark}>
              {p.marked ? t('Unstar this thread') : t('Star this thread')}
            </Item>
            {/* With no lanes there is nowhere to move it, so no heading over nothing. */}
            {p.lanes.length ? (
              <>
                <Rule />
                <div
                  style={{
                    padding: '4px 11px 5px',
                    font: '500 8.5px var(--mono)',
                    letterSpacing: '.13em',
                    color: 'var(--mute)'
                  }}
                >
                  {t('MOVE TO LANE')}
                </div>
              </>
            ) : null}
            {p.lanes.map((l) => (
              <div
                key={l.id}
                onClick={() => p.onMoveLane(l.id)}
                className="ctx-item"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 11px',
                  cursor: 'pointer',
                  font: '500 11.5px var(--sans)',
                  color: l.id === p.currentLane ? 'var(--ink)' : 'var(--ink2)'
                }}
              >
                {/* A lane is a word now, not a hue. The tick is what says
                    which one this thread is in. */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {laneLabel(l)}
                </div>
                <div style={{ font: '400 9px var(--mono)', color: 'var(--ink)', flex: 'none' }}>
                  {l.id === p.currentLane ? '✓' : ''}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
