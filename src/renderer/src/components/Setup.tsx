import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { k, LANGUAGES, langOf, setLang, t, tn, type Lang, type LanguageId } from '@shared/i18n'
import { HIGHLIGHTS, type HighlightId, type SafetyId, type ThemeId } from '@shared/types'
import {
  defaultLayout,
  folderName,
  NO_ABOUT,
  USES,
  type About,
  type AuthLook,
  type FolderLook,
  type LayoutFolder,
  type SetupAnswers,
  type SetupInfo,
  type SetupPlan,
  type UseId
} from '@shared/setup'
import { SKILLS, startingSkills, type SkillId } from '@shared/setupSkills'
import { SIGN_IN_COMMAND } from '@shared/signin'
import { applyHighlight, applyTheme, onSystemThemeChange, TEXT_LABELS, TEXT_STEPS } from '../lib/theme'
import { tx } from '../lib/i18n'

/**
 * THE SETUP WINDOW'S PAGE — the first thing a new install shows (main's
 * setup.ts opens it, before there is a folder or a main window).
 *
 * Eight screens down a rail, Back and Continue, and every answer held here
 * until the last one: Ready asks main what the answers would write, shows the
 * list, and only *Set up* writes it. The rail names every screen from the
 * start, so the whole of what will be asked is in view before the first
 * answer; a screen already passed is a click away.
 *
 * It looks like Lanes rather than like the pages Claude writes: the desk, one
 * sheet, mono capitals for labels, ink for the one thing to press.
 */

type StepId = 'welcome' | 'claude' | 'folder' | 'structure' | 'about' | 'skills' | 'look' | 'ready'
const STEPS: { id: StepId; label: string }[] = [
  { id: 'welcome', label: k('Welcome') },
  { id: 'claude', label: k('Claude Code') },
  { id: 'folder', label: k('Your folder') },
  { id: 'structure', label: k('Structure') },
  { id: 'about', label: k('About you') },
  { id: 'skills', label: k('Skills') },
  { id: 'look', label: k('Look') },
  { id: 'ready', label: k('Ready') }
]

const SAFETY: { id: SafetyId; label: string; note: string }[] = [
  {
    id: 'guarded',
    label: k('Guarded'),
    note: k('Claude asks before every change to a file, every command and every outside call. You answer above the composer.')
  },
  {
    id: 'standard',
    label: k('Standard'),
    note: k('Claude reads and edits notes freely, and asks before commands.')
  },
  {
    id: 'autonomous',
    label: k('Autonomous'),
    note: k('Claude runs any command and edits any file in this folder without asking.')
  }
]

const USE_LABELS: Record<UseId, string> = {
  writing: k('Writing'),
  research: k('Research'),
  projects: k('Projects and tasks'),
  journal: k('A journal'),
  studies: k('Studies'),
  pages: k('Planning pages'),
  tech: k('Technical notes')
}

const ROLE_NOTES: Record<string, string> = {
  inbox: k('New notes land here.'),
  projects: k('A folder per project.'),
  daily: k('A note per day.'),
  people: k('A note per person.'),
  templates: k('Templates for new notes. The name Lanes knows, so it stays.')
}

const INSTALL_COMMAND = 'curl -fsSL https://claude.ai/install.sh | bash'
const SETUP_PAGE = 'https://code.claude.com/docs/en/setup'

/* ---------- small parts, in the app's own vocabulary ---------- */

const caps = { font: '500 9.5px var(--mono)', letterSpacing: '.08em', color: 'var(--mute)', textTransform: 'uppercase' } as const
const lead = { font: '400 13px/1.6 var(--sans)', color: 'var(--ink3)', margin: 0, maxWidth: 520 } as const
const small = { font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)' } as const

function Button({
  kind = 'plain',
  onClick,
  disabled,
  children,
  mark
}: {
  kind?: 'ink' | 'plain' | 'quiet'
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
  mark?: string
}): React.JSX.Element {
  const ink = kind === 'ink'
  return (
    <button
      type="button"
      data-setup-button={mark}
      disabled={disabled}
      onClick={onClick}
      style={{
        height: 30,
        padding: kind === 'quiet' ? '0 6px' : '0 16px',
        borderRadius: 7,
        font: `${ink ? 600 : 500} 12px var(--sans)`,
        background: ink ? 'var(--ink)' : 'transparent',
        color: ink ? 'var(--onInk)' : kind === 'quiet' ? 'var(--ink3)' : 'var(--ink2)',
        border: kind === 'plain' ? '1px solid var(--rule)' : '1px solid transparent',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        whiteSpace: 'nowrap',
        WebkitAppRegion: 'no-drag'
      } as React.CSSProperties}
    >
      {children}
    </button>
  )
}

/** One of a few, side by side: the Settings control. */
function Segments<T extends string | number>({
  options,
  value,
  onPick,
  mark
}: {
  options: { id: T; label: string; title?: string }[]
  value: T
  onPick: (id: T) => void
  mark: string
}): React.JSX.Element {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap' }}>
      {options.map((o, i, all) => {
        const on = o.id === value
        return (
          <div
            key={String(o.id)}
            {...{ [`data-${mark}`]: String(o.id) }}
            data-on={on ? '1' : '0'}
            title={o.title}
            onClick={() => onPick(o.id)}
            style={{
              height: 26,
              padding: '0 12px',
              display: 'flex',
              alignItems: 'center',
              border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
              borderRightWidth: i === all.length - 1 || all.at(i + 1)?.id === value ? 1 : 0,
              borderRadius: i === 0 ? '6px 0 0 6px' : i === all.length - 1 ? '0 6px 6px 0' : 0,
              background: on ? 'var(--ink)' : 'transparent',
              color: on ? 'var(--onInk)' : 'var(--ink3)',
              cursor: 'pointer',
              font: '500 9.5px var(--mono)',
              letterSpacing: '.05em',
              textTransform: 'uppercase'
            }}
          >
            {o.label}
          </div>
        )
      })}
    </div>
  )
}

function Check({ on }: { on: boolean }): React.JSX.Element {
  return (
    <span
      style={{
        width: 14,
        height: 14,
        flex: 'none',
        marginTop: 2,
        borderRadius: 4,
        border: `1px solid ${on ? 'var(--ink)' : 'var(--rule)'}`,
        background: on ? 'var(--ink)' : 'transparent',
        color: 'var(--onInk)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        font: '700 9px var(--sans)'
      }}
    >
      {on ? '✓' : ''}
    </span>
  )
}

function Field({
  value,
  onChange,
  placeholder,
  mark,
  multi,
  width
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  mark: string
  multi?: boolean
  width?: number | string
}): React.JSX.Element {
  const style = {
    width: width ?? '100%',
    maxWidth: 520,
    border: '1px solid var(--edge)',
    borderRadius: 6,
    background: 'var(--sheet)',
    padding: multi ? '7px 10px' : '0 10px',
    height: multi ? 64 : 30,
    font: '400 13px/1.5 var(--sans)',
    color: 'var(--ink)'
  } as const
  return multi ? (
    <textarea data-setup-field={mark} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} style={style} />
  ) : (
    <input data-setup-field={mark} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} style={style} />
  )
}

function Label({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div style={{ font: '500 12.5px var(--sans)', color: 'var(--ink)', marginBottom: 7 }}>{children}</div>
}

function Note({ children, mark }: { children: React.ReactNode; mark?: string }): React.JSX.Element {
  return (
    <div
      data-setup-note={mark}
      style={{
        border: '1px solid var(--edge)',
        background: 'var(--card)',
        borderRadius: 8,
        padding: '10px 12px',
        font: '400 12px/1.55 var(--sans)',
        color: 'var(--ink2)',
        maxWidth: 520
      }}
    >
      {children}
    </div>
  )
}

function Command({ text, mark }: { text: string; mark: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: 520 }}>
      <code
        data-setup-command={mark}
        style={{
          flex: 1,
          minWidth: 0,
          font: '500 12px var(--mono)',
          background: 'var(--code)',
          border: '1px solid var(--edge)',
          borderRadius: 6,
          padding: '7px 10px',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
          userSelect: 'text'
        }}
      >
        {text}
      </code>
      <Button
        onClick={() =>
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1600)
          })
        }
      >
        {copied ? t('Copied') : t('Copy')}
      </Button>
    </div>
  )
}

/* ---------- the window ---------- */

export default function Setup(): React.JSX.Element {
  const [info, setInfo] = useState<SetupInfo | null>(null)
  const [at, setAt] = useState(0)
  const [reached, setReached] = useState(0)
  const [language, setLanguage] = useState<LanguageId>('system')
  const [auth, setAuth] = useState<AuthLook | 'asking'>('asking')
  const [safety, setSafety] = useState<SafetyId>('guarded')
  const [folder, setFolder] = useState<FolderLook | null>(null)
  const [layOut, setLayOut] = useState(true)
  const [layout, setLayout] = useState<LayoutFolder[] | null>(null)
  const [projects, setProjects] = useState(['', '', ''])
  const [lanesFrom, setLanesFrom] = useState<string[]>([])
  const [about, setAbout] = useState<About>(NO_ABOUT)
  const [skills, setSkills] = useState<SkillId[] | null>(null)
  const [theme, setTheme] = useState<ThemeId>('auto')
  const [highlight, setHighlight] = useState<HighlightId>('yellow')
  const [textScale, setTextScale] = useState(1)
  const [lanesUi, setLanesUi] = useState(true)
  const [plan, setPlan] = useState<SetupPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [, redraw] = useState(0)
  const body = useRef<HTMLDivElement>(null)

  const lang: Lang = langOf(language, info?.systemLang ?? 'en')
  setLang(lang)
  const steps = useMemo(() => STEPS.filter((s) => !(info?.again && s.id === 'folder')), [info?.again])
  const step = steps[Math.min(at, steps.length - 1)].id

  const askAuth = useCallback(async () => {
    setAuth('asking')
    setAuth(await window.lanes.setup.auth())
  }, [])

  useEffect(() => {
    void (async () => {
      const i = await window.lanes.setup.info()
      if (!i) return
      setInfo(i)
      setLanguage(i.language)
      setSafety(i.start.safety)
      setTheme(i.start.theme)
      setHighlight(i.start.highlight)
      setTextScale(i.start.textScale)
      if (i.folder) {
        setFolder(i.folder)
        setLayOut(i.folder.notes === 0)
        setLanesUi(!i.folder.ui)
      }
      void askAuth()
    })()
  }, [askAuth])

  // The window wears the theme picked on the Look screen as it is picked: the window is the preview.
  useEffect(() => {
    applyTheme(theme, textScale)
    applyHighlight(highlight)
    if (theme !== 'auto') return
    return onSystemThemeChange(() => applyTheme('auto', textScale))
  }, [theme, highlight, textScale])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t('Set up Lanes')
  }, [lang])

  // Each screen starts at its top.
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [step])

  const pickLanguage = (id: LanguageId): void => {
    setLanguage(id)
    void window.lanes.setup.language(id)
    redraw((n) => n + 1)
  }

  // The starter names follow the language until someone types one of their own.
  const names = layout ?? defaultLayout(lang)
  const uses = about.uses
  const ticked = skills ?? startingSkills(uses)

  const answers = useCallback(
    (): SetupAnswers => ({
      language,
      safety,
      folder: folder?.path ?? '',
      layout: folder && folder.notes === 0 && layOut ? names : [],
      projects: folder && folder.notes === 0 && layOut ? projects.filter((p) => folderName(p)) : [],
      lanesFrom: folder && folder.notes > 0 ? lanesFrom : [],
      about: folder?.aboutMe ? NO_ABOUT : about,
      skills: ticked.filter((id) => !folder?.skills.includes(id)),
      theme,
      highlight,
      textScale,
      lanesUi: lanesUi && !folder?.ui
    }),
    [language, safety, folder, layOut, names, projects, lanesFrom, about, ticked, theme, highlight, textScale, lanesUi]
  )

  // Ready asks main what the answers come to, each time it is reached.
  useEffect(() => {
    if (step !== 'ready' || !folder) return
    setPlan(null)
    void window.lanes.setup.plan(answers()).then(setPlan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  const go = (to: number): void => {
    const next = Math.max(0, Math.min(steps.length - 1, to))
    setAt(next)
    setReached((r) => Math.max(r, next))
  }
  const canGo = step !== 'folder' || !!folder

  const finish = async (): Promise<void> => {
    setBusy(true)
    const r = await window.lanes.setup.finish(answers())
    if (r.ok) document.documentElement.dataset.setupFinished = '1'
    else setBusy(false)
  }

  const pick = async (): Promise<void> => {
    const look = await window.lanes.setup.pick()
    if (!look) return
    setFolder(look)
    setLayOut(look.notes === 0)
    setLanesFrom([])
    setLanesUi(!look.ui)
  }

  if (!info) return <div style={{ height: '100%', background: 'var(--desk)' }} />

  /* ---------- the screens ---------- */

  const head = (title: string, text?: React.ReactNode): React.JSX.Element => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 26 }}>
      <h1 data-setup-title={step} style={{ font: '600 22px/1.25 var(--sans)', letterSpacing: '-.01em', margin: 0, color: 'var(--ink)' }}>
        {title}
      </h1>
      {text ? <p style={lead}>{text}</p> : null}
    </div>
  )
  const block = (children: React.ReactNode, gap = 10): React.JSX.Element => (
    <div style={{ display: 'flex', flexDirection: 'column', gap, marginBottom: 26 }}>{children}</div>
  )

  const screens: Record<StepId, () => React.JSX.Element> = {
    welcome: () => (
      <>
        {head(
          info.again ? t('Set up this folder') : t('Welcome to Lanes'),
          info.again
            ? t('The same steps as a first launch, on the folder Lanes has. Nothing in it is written over: what is there already is kept.')
            : t('Lanes is a place to write in a folder of Markdown notes, with Claude working beside you in the same folder.')
        )}
        {info.again ? null : block(<p style={lead}>{t('No account, no cloud, no tracking. Your notes stay in your folder.')}</p>)}
        {block(
          <>
            <div style={caps}>{t('Language')}</div>
            <Segments
              mark="setup-language"
              value={language}
              onPick={pickLanguage}
              options={LANGUAGES.map((l) => ({ id: l.id, label: l.id === 'system' ? t('System') : l.name }))}
            />
            <div style={small}>{t('What Lanes says. Your notes and what Claude writes are not translated.')}</div>
          </>
        )}
        {block(
          <>
            <div style={caps}>{t('What setup asks')}</div>
            <p style={lead}>
              {info.again
                ? t('About six short screens. Nothing is written until the last one, and there you see the list first.')
                : t('About eight short screens: Claude Code, your folder and how it is laid out, who you are, the skills to start with, and the look. Nothing is written until the last one, and there you see the list first.')}
            </p>
          </>
        )}
        {info.again ? null : (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Button kind="ink" mark="start" onClick={() => go(1)}>
              {t('Set up Lanes')}
            </Button>
            <Button mark="sample" onClick={() => void window.lanes.setup.sample()}>
              {t('Try the sample instead')}
            </Button>
          </div>
        )}
      </>
    ),

    claude: () => (
      <>
        {head(
          t('Claude Code'),
          t('Lanes runs on the Claude Code you already have, under your own account. It keeps no account, key or login of its own.')
        )}
        {block(
          <>
            <div style={caps}>{t('On this Mac')}</div>
            {auth === 'asking' ? (
              <Note mark="asking">{t('Asking Claude Code…')}</Note>
            ) : auth === 'missing' ? (
              <>
                <Note mark="missing">
                  <b>{t('Claude Code isn’t installed yet.')}</b> {t('Run this in Terminal, then sign in with `claude` once:')}
                </Note>
                <Command mark="install" text={INSTALL_COMMAND} />
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Button mark="check-again" onClick={() => void askAuth()}>
                    {t('Check again')}
                  </Button>
                  <a href={SETUP_PAGE} target="_blank" rel="noreferrer" style={{ ...small, color: 'var(--ink2)' }}>
                    {t('The setup guide')}
                  </a>
                </div>
              </>
            ) : auth && !auth.loggedIn ? (
              <>
                <Note mark="signed-out">
                  <b>{t('Claude Code is installed, but not signed in.')}</b> {t('Run this in Terminal, then come back:')}
                </Note>
                <Command mark="sign-in" text={SIGN_IN_COMMAND} />
                <div>
                  <Button mark="check-again" onClick={() => void askAuth()}>
                    {t('Check again')}
                  </Button>
                </div>
              </>
            ) : auth ? (
              <Note mark="ready">
                <b>✓ {t('Claude Code is installed and signed in.')}</b>
              </Note>
            ) : (
              <Note mark="unknown">{t('Lanes couldn’t ask Claude Code. You can go on, and sign in later if a thread asks.')}</Note>
            )}
            {auth === 'missing' || (auth && auth !== 'asking' && !auth.loggedIn) ? (
              <div style={small}>{t('You can go on without it, and set it up before your first thread.')}</div>
            ) : null}
          </>
        )}
        {block(
          <>
            <div style={caps}>{t('How much may Claude do without asking?')}</div>
            {SAFETY.map((s) => {
              const on = safety === s.id
              return (
                <div
                  key={s.id}
                  data-setup-safety={s.id}
                  data-on={on ? '1' : '0'}
                  onClick={() => setSafety(s.id)}
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'flex-start',
                    padding: '10px 12px',
                    maxWidth: 520,
                    borderRadius: 8,
                    border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                    background: on ? 'var(--wash)' : 'transparent',
                    cursor: 'pointer'
                  }}
                >
                  <span
                    style={{
                      width: 13,
                      height: 13,
                      flex: 'none',
                      marginTop: 2,
                      borderRadius: '50%',
                      border: `1px solid ${on ? 'var(--ink)' : 'var(--rule)'}`,
                      boxShadow: on ? 'inset 0 0 0 3px var(--sheet), inset 0 0 0 7px var(--ink)' : undefined
                    }}
                  />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ font: '600 12.5px var(--sans)' }}>
                      {t(s.label)}
                      {s.id === 'guarded' ? <span style={{ ...caps, marginLeft: 8 }}>{t('Recommended to start')}</span> : null}
                    </span>
                    <span style={small}>{t(s.note)}</span>
                  </span>
                </div>
              )
            })}
            <div style={small}>{t('Settings → Safety changes it any time.')}</div>
          </>
        )}
      </>
    ),

    folder: () => (
      <>
        {head(
          t('Your folder'),
          t('Lanes works in one folder of Markdown notes. Every thread runs there, and every note is read from there. Choose one you have, or make a new one in the picker.')
        )}
        {folder ? (
          block(
            <>
              <div style={caps}>{t('Lanes will work in')}</div>
              <Note mark="folder">
                <div style={{ font: '600 13px var(--sans)', color: 'var(--ink)' }}>{folder.name}</div>
                <div style={{ font: '400 11px var(--mono)', color: 'var(--ink3)', margin: '2px 0 8px' }}>{folder.shown}</div>
                <div data-setup-folder-says="1">
                  {folder.empty
                    ? t('It is empty. Setup can lay it out for you, next.')
                    : folder.notes === 0
                      ? t('It has no notes yet. Setup can lay it out for you, next.')
                      : tn(folder.notes, '{n} note', '{n} notes') +
                        ' · ' +
                        tn(folder.folders.length, '{n} folder', '{n} folders') +
                        '. ' +
                        t('Nothing in it is moved or changed.')}
                </div>
                {folder.claudeMd ? <div style={{ ...small, marginTop: 6 }}>{t('It has a CLAUDE.md: setup adds a section to it, and changes nothing else in it.')}</div> : null}
              </Note>
              <div>
                <Button mark="pick" onClick={() => void pick()}>
                  {t('Choose another…')}
                </Button>
              </div>
            </>
          )
        ) : (
          <div>
            <Button kind="ink" mark="pick" onClick={() => void pick()}>
              {t('Choose a folder…')}
            </Button>
          </div>
        )}
      </>
    ),

    structure: () => {
      if (folder && folder.notes > 0) {
        const offered = folder.folders.filter(
          (f) => f !== '_templates' && f !== 'ui' && !info.lanes.some((l) => l.folder.toLowerCase() === f.toLowerCase())
        )
        return (
          <>
            {head(
              t('Lanes'),
              t('Your folder keeps its own layout: nothing is moved. A lane is a folder you work in by topic or project. Threads that work on its notes are filed under it in the rail.')
            )}
            {offered.length ? (
              block(
                <>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                    <div style={caps}>{t('Make lanes of these folders')}</div>
                    <Button kind="quiet" onClick={() => setLanesFrom(lanesFrom.length === offered.length ? [] : offered)}>
                      {lanesFrom.length === offered.length ? t('None') : t('All')}
                    </Button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 250px))', gap: '6px 16px' }}>
                    {offered.map((f) => {
                      const on = lanesFrom.includes(f)
                      return (
                        <div
                          key={f}
                          data-setup-lane={f}
                          data-on={on ? '1' : '0'}
                          onClick={() => setLanesFrom((l) => (l.includes(f) ? l.filter((x) => x !== f) : [...l, f]))}
                          style={{ display: 'flex', gap: 8, cursor: 'pointer', font: '400 12.5px var(--sans)', minWidth: 0 }}
                        >
                          <Check on={on} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f}</span>
                        </div>
                      )
                    })}
                  </div>
                </>
              )
            ) : (
              <Note>{t('There are no top-level folders left to make lanes of. Settings → Notes & lanes adds one any time.')}</Note>
            )}
            {info.lanes.length ? <div style={small}>{tn(info.lanes.length, 'You have {n} lane already; it stays as it is.', 'You have {n} lanes already; they stay as they are.')}</div> : null}
          </>
        )
      }
      return (
        <>
          {head(t('Structure'), t('A few folders to start with. Rename them, untick what you don’t need, or keep the folder as it is.'))}
          {block(
            <div
              data-setup-layout="1"
              data-on={layOut ? '1' : '0'}
              onClick={() => setLayOut(!layOut)}
              style={{ display: 'flex', gap: 8, cursor: 'pointer', font: '500 12.5px var(--sans)' }}
            >
              <Check on={layOut} />
              {t('Lay out the folder')}
            </div>
          )}
          {layOut ? (
            <>
              {block(
                names.map((l, i) => {
                  const fixed = l.role === 'templates'
                  return (
                    <div key={l.role} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span
                        data-setup-role={l.role}
                        data-on={l.on ? '1' : '0'}
                        onClick={() => setLayout((was) => (was ?? names).map((x, j) => (j === i ? { ...x, on: !x.on } : x)))}
                        style={{ cursor: 'pointer', display: 'flex' }}
                      >
                        <Check on={l.on} />
                      </span>
                      {fixed ? (
                        <code style={{ width: 170, font: '500 12px var(--mono)', color: 'var(--ink2)', padding: '0 10px' }}>{l.name}/</code>
                      ) : (
                        <Field
                          mark={`role-${l.role}`}
                          width={170}
                          value={l.name}
                          onChange={(v) => setLayout((was) => (was ?? names).map((x, j) => (j === i ? { ...x, name: v } : x)))}
                        />
                      )}
                      <span style={{ ...small, opacity: l.on ? 1 : 0.5 }}>{t(ROLE_NOTES[l.role])}</span>
                    </div>
                  )
                }),
                8
              )}
              {block(
                <>
                  <Label>{t('What are you working on right now?')}</Label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {projects.map((p, i) => (
                      <Field
                        key={i}
                        mark={`project-${i}`}
                        width={160}
                        value={p}
                        placeholder={[t('e.g. Garden'), t('Book'), t('Moving house')][i]}
                        onChange={(v) => setProjects((was) => was.map((x, j) => (j === i ? v : x)))}
                      />
                    ))}
                  </div>
                  <div style={small}>{t('Each gets a folder under projects, and a lane: threads that work on its notes are filed under it. Up to three; more any time.')}</div>
                </>
              )}
            </>
          ) : (
            <Note>{t('The folder stays as it is. Settings → Notes & lanes adds lanes any time.')}</Note>
          )}
        </>
      )
    },

    about: () => (
      <>
        {head(t('About you'), t('So Claude knows who it works with from the first thread. Every field is optional.'))}
        {folder?.aboutMe ? (
          <Note mark="about-kept">{t('Your folder has an about-me.md already. It is kept as it is; the interview can add to it later.')}</Note>
        ) : (
          <>
            {block(
              <>
                <Label>{t('What should Claude call you?')}</Label>
                <Field mark="name" width={260} value={about.name} onChange={(name) => setAbout((a) => ({ ...a, name }))} />
              </>,
              0
            )}
            {block(
              <>
                <Label>{t('What do you do?')}</Label>
                <Field
                  mark="work"
                  value={about.work}
                  placeholder={t('e.g. Designer at a small studio, writing a book on the side')}
                  onChange={(work) => setAbout((a) => ({ ...a, work }))}
                />
              </>,
              0
            )}
            {block(
              <>
                <Label>{t('What will you use Lanes for?')}</Label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxWidth: 540 }}>
                  {USES.map((u) => {
                    const on = uses.includes(u)
                    return (
                      <div
                        key={u}
                        data-setup-use={u}
                        data-on={on ? '1' : '0'}
                        onClick={() => setAbout((a) => ({ ...a, uses: a.uses.includes(u) ? a.uses.filter((x) => x !== u) : [...a.uses, u] }))}
                        style={{
                          height: 26,
                          padding: '0 11px',
                          display: 'flex',
                          alignItems: 'center',
                          borderRadius: 99,
                          border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                          background: on ? 'var(--ink)' : 'transparent',
                          color: on ? 'var(--onInk)' : 'var(--ink2)',
                          font: '500 11.5px var(--sans)',
                          cursor: 'pointer'
                        }}
                      >
                        {t(USE_LABELS[u])}
                      </div>
                    )
                  })}
                </div>
              </>,
              0
            )}
            {block(
              <>
                <Label>{t('How should Claude answer?')}</Label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Segments
                    mark="setup-length"
                    value={about.length}
                    onPick={(length) => setAbout((a) => ({ ...a, length }))}
                    options={[
                      { id: '', label: t('As it fits') },
                      { id: 'short', label: t('Short') },
                      { id: 'thorough', label: t('Thorough') }
                    ]}
                  />
                  <Segments
                    mark="setup-reply"
                    value={about.replyIn}
                    onPick={(replyIn) => setAbout((a) => ({ ...a, replyIn }))}
                    options={[
                      { id: 'mine', label: t('In my language') },
                      { id: 'en', label: 'English' },
                      { id: 'de', label: 'Deutsch' }
                    ]}
                  />
                </div>
              </>,
              0
            )}
            {block(
              <>
                <Label>{t('Anything Claude should always know?')}</Label>
                <Field
                  mark="always"
                  multi
                  value={about.always}
                  placeholder={t('e.g. I work Monday to Thursday. Never suggest meetings before ten.')}
                  onChange={(always) => setAbout((a) => ({ ...a, always }))}
                />
              </>,
              0
            )}
            <div style={small}>
              {tx('Kept in {file} in your folder. Claude reads it at the start of every thread, and you can change it like any note.', {
                file: <code style={{ font: '500 11px var(--mono)' }}>about-me.md</code>
              })}
            </div>
          </>
        )}
      </>
    ),

    skills: () => (
      <>
        {head(
          t('Skills'),
          t('Skills are instructions Claude follows when you ask for them: type / in a thread. These are a start, picked for what you said you do. Change them in Settings → Skills, or ask Claude to write new ones.')
        )}
        {block(
          SKILLS.map((s) => {
            const there = folder?.skills.includes(s.id)
            const on = there || ticked.includes(s.id)
            return (
              <div
                key={s.id}
                data-setup-skill={s.id}
                data-on={on ? '1' : '0'}
                onClick={() => {
                  if (there) return
                  setSkills((was) => {
                    const now = was ?? startingSkills(uses)
                    return now.includes(s.id) ? now.filter((x) => x !== s.id) : [...now, s.id]
                  })
                }}
                style={{ display: 'flex', gap: 10, cursor: there ? 'default' : 'pointer', maxWidth: 540, opacity: there ? 0.6 : 1 }}
              >
                <Check on={on} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ font: '600 12.5px var(--sans)' }}>
                    {t(s.label)} <span style={{ font: '500 11px var(--mono)', color: 'var(--mute)', marginLeft: 4 }}>/{s.id}</span>
                    {there ? <span style={{ ...caps, marginLeft: 8 }}>{t('In your folder already')}</span> : null}
                  </span>
                  <span style={small}>{t(s.note)}</span>
                </span>
              </div>
            )
          }),
          12
        )}
        {folder && folder.skills.filter((id) => !SKILLS.some((s) => s.id === id)).length ? (
          <div style={small}>
            {t('Your own skills stay as they are: {list}.', {
              list: folder.skills.filter((id) => !SKILLS.some((s) => s.id === id)).join(', ')
            })}
          </div>
        ) : null}
      </>
    ),

    look: () => (
      <>
        {head(t('Look'), t('How Lanes looks, and how the pages Claude writes look. This window shows each choice as you make it.'))}
        {block(
          <>
            <div style={caps}>{t('Theme')}</div>
            <Segments
              mark="setup-theme"
              value={theme}
              onPick={setTheme}
              options={[
                { id: 'light' as ThemeId, label: t('Light') },
                { id: 'dark' as ThemeId, label: t('Dark') },
                { id: 'auto' as ThemeId, label: t('Auto'), title: t('Follows the Mac') }
              ]}
            />
          </>
        )}
        {block(
          <>
            <div style={caps}>{t('Highlight')}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {HIGHLIGHTS.map((h) => {
                  const on = highlight === h.id
                  return (
                    <div
                      key={h.id}
                      data-setup-hl={h.id}
                      data-on={on ? '1' : '0'}
                      title={t(h.name)}
                      onClick={() => setHighlight(h.id)}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        cursor: 'pointer',
                        background: `var(--hl-${h.id})`,
                        boxShadow: on ? '0 0 0 1.5px var(--sheet), 0 0 0 3px var(--ink)' : 'inset 0 0 0 1px var(--edge)'
                      }}
                    />
                  )
                })}
              </div>
              <span style={small}>
                {tx('The colour of {marked} words.', {
                  marked: <span style={{ background: 'var(--hl)', color: 'var(--ink)' }}>{t('==marked==')}</span>
                })}
              </span>
            </div>
          </>
        )}
        {block(
          <>
            <div style={caps}>{t('Text size')}</div>
            <Segments
              mark="setup-text"
              value={textScale}
              onPick={setTextScale}
              options={TEXT_STEPS.map((v, i) => ({ id: v, label: t(TEXT_LABELS[i]) }))}
            />
            <p style={{ ...lead, fontSize: 14 * textScale, color: 'var(--body)' }}>
              {tx('Notes and Claude’s answers are set in this size. {marked} stays readable in either theme.', {
                marked: <span style={{ background: 'var(--hl)', color: 'var(--ink)' }}>{t('A highlight')}</span>
              })}
            </p>
          </>
        )}
        {block(
          <>
            <div style={caps}>{t('Pages Claude writes')}</div>
            {folder?.ui ? (
              <Note mark="ui-kept">{t('Your folder has a ui/ folder already. It is kept as it is.')}</Note>
            ) : (
              <div
                data-setup-lanes-ui="1"
                data-on={lanesUi ? '1' : '0'}
                onClick={() => setLanesUi(!lanesUi)}
                style={{ display: 'flex', gap: 10, cursor: 'pointer', maxWidth: 540 }}
              >
                <Check on={lanesUi} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ font: '600 12.5px var(--sans)' }}>{t('Use Lanes UI')}</span>
                  <span style={small}>
                    {t('One look for every HTML page Claude writes in your folder, light and dark: plans, boards, reviews. Copied into ui/, and CLAUDE.md tells Claude to use it.')}
                  </span>
                </span>
              </div>
            )}
          </>
        )}
      </>
    ),

    ready: () => {
      const made = plan?.items.filter((i) => i.act !== 'keep') ?? []
      const kept = plan?.items.filter((i) => i.act === 'keep') ?? []
      const word = (i: SetupPlan['items'][number]): string =>
        i.act === 'section' ? t('a section added') : i.kind === 'folder' ? t('new folder') : i.kind === 'ui' ? t('Lanes UI') : t('new')
      const safetyName = t(SAFETY.find((s) => s.id === safety)?.label ?? '')
      return (
        <>
          {head(
            t('Ready'),
            info.again
              ? t('This is everything setup will write. Nothing else in your folder is touched.')
              : tx('This is everything setup will write, in {folder}. Nothing else is touched.', {
                  folder: <b style={{ color: 'var(--ink2)' }}>{folder?.name}</b>
                })
          )}
          {!plan ? (
            <Note>{t('Working out the list…')}</Note>
          ) : (
            <>
              {block(
                <>
                  <div style={caps}>{t('In your folder')}</div>
                  <div data-setup-plan="1" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {made.map((i) => (
                      <div key={i.path} data-setup-item={i.path} data-act={i.act} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                        <code style={{ font: '500 12px var(--mono)', color: 'var(--ink)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.path}</code>
                        <span style={{ ...caps, flex: 'none' }}>{word(i)}</span>
                      </div>
                    ))}
                  </div>
                  {kept.length ? (
                    <div style={small}>
                      {t('There already, and kept as they are: {list}.', { list: kept.map((i) => i.path).join(', ') })}
                    </div>
                  ) : null}
                </>,
                6
              )}
              {block(
                <>
                  <div style={caps}>{t('Settings')}</div>
                  <div data-setup-settings="1" style={{ ...small, color: 'var(--ink2)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span>{t('Safety: {mode}', { mode: safetyName })}</span>
                    <span>
                      {t('Language: {lang}', { lang: language === 'system' ? t('System') : (LANGUAGES.find((l) => l.id === language)?.name ?? '') })}
                    </span>
                    {plan.newLanes.length ? <span>{t('Lanes: {list}', { list: plan.newLanes.map((l) => l.name).join(', ') })}</span> : null}
                    {plan.state.newNoteFolder ? <span>{t('New notes go to {folder}/', { folder: plan.state.newNoteFolder })}</span> : null}
                  </div>
                </>,
                6
              )}
              {ticked.includes('get-to-know-me') && !folder?.skills.includes('get-to-know-me')
                ? block(
                    <p style={lead}>
                      {tx('Then Lanes opens, with {skill} waiting in a new thread: Claude asks a few questions, one at a time, and adds what it learns to about-me.md. It is sent only when you press ↵.', {
                        skill: <code style={{ font: '500 12px var(--mono)', color: 'var(--ink)' }}>/get-to-know-me</code>
                      })}
                    </p>
                  )
                : null}
            </>
          )}
        </>
      )
    }
  }

  const last = at === steps.length - 1

  return (
    <div data-setup="1" data-setup-step={step} style={{ height: '100%', display: 'flex', background: 'var(--desk)', color: 'var(--ink)' }}>
      {/* The rail: every screen named from the start; one passed is a click away. */}
      <aside
        style={{
          width: 210,
          flex: 'none',
          padding: '58px 18px 20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          WebkitAppRegion: 'drag'
        } as React.CSSProperties}
      >
        <div style={{ font: '600 9.5px var(--mono)', letterSpacing: '.14em', color: 'var(--ink)' }}>LANES</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {steps.map((s, i) => {
            const now = i === at
            const open = i <= reached && !busy
            return (
              <div
                key={s.id}
                data-setup-rail={s.id}
                data-now={now ? '1' : '0'}
                onClick={() => open && go(i)}
                style={{
                  display: 'flex',
                  gap: 9,
                  alignItems: 'center',
                  height: 26,
                  padding: '0 8px',
                  marginLeft: -8,
                  borderRadius: 6,
                  background: now ? 'var(--sel)' : 'transparent',
                  font: `${now ? 600 : 500} 12px var(--sans)`,
                  color: now ? 'var(--ink)' : i < reached || i < at ? 'var(--ink2)' : 'var(--ink3)',
                  cursor: open && !now ? 'pointer' : 'default',
                  WebkitAppRegion: 'no-drag'
                } as React.CSSProperties}
              >
                <span style={{ width: 14, font: '500 10px var(--mono)', color: 'var(--mute)', textAlign: 'right' }}>
                  {i < at ? '✓' : i + 1}
                </span>
                {t(s.label)}
              </div>
            )
          })}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ ...small, color: 'var(--mute)' }}>{t('Nothing is written until the last step.')}</div>
      </aside>

      <main
        style={{
          flex: 1,
          minWidth: 0,
          margin: '10px 10px 10px 0',
          background: 'var(--sheet)',
          borderRadius: 10,
          boxShadow: 'var(--sh1)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <div style={{ height: 26, flex: 'none', WebkitAppRegion: 'drag' } as React.CSSProperties} />
        <div ref={body} style={{ flex: 1, overflowY: 'auto', padding: '18px 48px 28px' }}>
          {screens[step]()}
        </div>
        <footer
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderTop: '1px solid var(--div)'
          }}
        >
          {at === 0 ? (
            <Button kind="quiet" mark="quit" onClick={() => void window.lanes.setup.quit()}>
              {info.again ? t('Cancel') : t('Quit')}
            </Button>
          ) : (
            <Button kind="quiet" mark="back" disabled={busy} onClick={() => go(at - 1)}>
              {t('Back')}
            </Button>
          )}
          <div style={{ flex: 1 }} />
          <span style={{ font: '500 9.5px var(--mono)', color: 'var(--mute)', letterSpacing: '.05em' }}>
            {at + 1} / {steps.length}
          </span>
          {step === 'welcome' && !info.again ? null : last ? (
            <Button kind="ink" mark="finish" disabled={busy || !plan} onClick={() => void finish()}>
              {busy ? t('Setting up…') : t('Set up')}
            </Button>
          ) : (
            <Button kind="ink" mark="next" disabled={!canGo} onClick={() => go(at + 1)}>
              {t('Continue')}
            </Button>
          )}
        </footer>
      </main>
    </div>
  )
}
