import type { Lang } from './i18n.ts'
import type { SafetyId } from './types'
import type { About } from './setup.ts'
import { SKILLS, type SkillId, type Where } from './setupSkills.ts'

/**
 * WHAT SETUP WRITES INTO THE FOLDER, word for word.
 *
 * Two kinds, with two rules. The person's own notes — *Start here* and
 * `about-me.md` — are written in the language the window speaks, since they
 * are theirs to read and change. What Claude reads — the section of
 * CLAUDE.md, the skills — is English, like everything Lanes sends: a
 * setting in the window never changes how Claude reads a request.
 *
 * Notes are whole texts per language rather than sentences looked up one by
 * one: a note is read top to bottom, and German orders it its own way.
 */

const USE_WORDS: Record<Lang, Record<string, string>> = {
  en: {
    writing: 'writing',
    research: 'research',
    projects: 'projects and tasks',
    meetings: 'meetings',
    ideas: 'ideas',
    journal: 'a journal',
    studies: 'studies',
    pages: 'planning pages',
    tech: 'technical notes'
  },
  de: {
    writing: 'Schreiben',
    research: 'Recherche',
    projects: 'Projekte und Aufgaben',
    meetings: 'Meetings',
    ideas: 'Ideen',
    journal: 'Tagebuch',
    studies: 'Studium',
    pages: 'Planungsseiten',
    tech: 'technische Notizen'
  }
}

const one = (s: string): string => s.replace(/\s*\n\s*/g, ' ').trim()

/** `about-me.md`: what the person said on the About-you screen, and room for the interview to add to. */
export function aboutMeNote(lang: Lang, a: About): string {
  const de = lang === 'de'
  const lines: string[] = []
  const line = (label: string, value: string): void => {
    if (value) lines.push(`- **${label}:** ${value}`)
  }
  line(de ? 'Name' : 'Name', one(a.name))
  line(de ? 'Was ich mache' : 'What I do', one(a.work))
  line(de ? 'Wofür ich Lanes nutze' : 'What I use Lanes for', a.uses.map((u) => USE_WORDS[lang][u] ?? u).join(', '))
  if (a.length === 'short') line(de ? 'Antworten' : 'Answers', de ? 'kurz und direkt' : 'short and direct')
  if (a.length === 'thorough') line(de ? 'Antworten' : 'Answers', de ? 'ausführlich, mit Begründung' : 'thorough, with the reasoning')
  line(
    de ? 'Sprache' : 'Language',
    a.replyIn === 'en'
      ? de
        ? 'immer auf Englisch'
        : 'always in English'
      : a.replyIn === 'de'
        ? de
          ? 'immer auf Deutsch'
          : 'always in German'
        : de
          ? 'in der Sprache, in der ich schreibe'
          : 'in the language I write in'
  )
  const always = a.always.trim()
  if (de) {
    return `# Über mich

Was Claude über mich wissen soll. Claude liest diese Notiz zu Beginn jedes Threads, weil CLAUDE.md auf sie verweist. Ändere sie, wann immer du willst.

${lines.join('\n')}

## Immer im Kopf behalten

${always || '_Noch nichts. Eine Zeile pro Punkt, zum Beispiel: keine Emojis._'}

## Mehr

_Was \`/get-to-know-me\` im Gespräch erfährt, kommt hierher._
`
  }
  return `# About me

What Claude should know about me. Claude reads this note at the start of every thread, because CLAUDE.md points to it. Change it whenever you like.

${lines.join('\n')}

## Always keep in mind

${always || '_Nothing yet. One line each, for example: no emoji._'}

## More

_What \`/get-to-know-me\` learns in its interview goes here._
`
}

/** The section setup keeps in CLAUDE.md: where things are, and who the person is (by import). English. */
export function claudeSection(ctx: { where: Where; lanesUi: boolean; about?: boolean; rules?: string[] }): string {
  const w = ctx.where
  const lines = ctx.about === false ? [] : ['- Who I am, and how I like answers: @about-me.md']
  if (w.inbox) lines.push(`- New notes go to \`${w.inbox}/\`.`)
  if (w.projects) lines.push(`- Projects live under \`${w.projects}/\`, one folder each.`)
  if (w.daily) lines.push(`- Daily notes are \`${w.daily}/YYYY-MM-DD.md\`.`)
  if (w.people) lines.push(`- Notes about people are in \`${w.people}/\`, one note per person.`)
  if (w.templates) lines.push(`- Templates are in \`${w.templates}/\`. Copy them to fill them in; never edit them in place.`)
  if (w.sources) lines.push(`- Sources (PDFs, clippings, transcripts) are filed in \`${w.sources}/\` as they came; notes about them link back.`)
  if (w.meetings) lines.push(`- Meeting notes are in \`${w.meetings}/\`, one note per meeting.`)
  let out = `## This folder

This folder is a vault of Markdown notes, opened in Lanes: notes on the right of the window, threads on the left.

${lines.join('\n')}
`
  if (ctx.rules?.length) {
    out += `
## House rules

${ctx.rules.map((r) => `- ${r}`).join('\n')}
`
  }
  if (ctx.lanesUi) {
    out += `
## Pages use Lanes UI

HTML pages in this folder link \`/ui/lanes-ui.css\` and \`/ui/lanes-ui.js\` and follow \`ui/README.md\`. Read it before writing or changing a page.
`
  }
  return out
}

/** *Start here*: the guide to a folder setup laid out, in the window's language. */
export function startHereNote(
  lang: Lang,
  ctx: { where: Where; projects: string[]; skills: SkillId[]; lanesUi: boolean; safety?: SafetyId }
): string {
  const w = ctx.where
  const de = lang === 'de'
  const code = (s: string): string => `\`${s}/\``
  const rows: string[] = []
  if (w.inbox) rows.push(de ? `- ${code(w.inbox)}: hier landen neue Notizen (⌘N).` : `- ${code(w.inbox)}: new notes land here (⌘N).`)
  if (w.projects) {
    const named = ctx.projects.map((p) => `**${p}**`).join(', ')
    rows.push(
      de
        ? `- ${code(w.projects)}: ein Ordner pro Projekt.${named ? ` Deine: ${named}. Jedes ist eine Lane: Threads, die an seinen Notizen arbeiten, stehen in der Leiste links darunter.` : ''}`
        : `- ${code(w.projects)}: a folder per project.${named ? ` Yours: ${named}. Each is a lane: threads that work on its notes are filed under it in the rail.` : ''}`
    )
  }
  if (w.daily) rows.push(de ? `- ${code(w.daily)}: eine Notiz pro Tag.` : `- ${code(w.daily)}: a note per day.`)
  if (w.people) rows.push(de ? `- ${code(w.people)}: eine Notiz pro Person.` : `- ${code(w.people)}: a note per person.`)
  if (w.meetings) rows.push(de ? `- ${code(w.meetings)}: eine Notiz pro Meeting.` : `- ${code(w.meetings)}: a note per meeting.`)
  if (w.notes) rows.push(de ? `- ${code(w.notes)}: alles andere.` : `- ${code(w.notes)}: everything else.`)
  if (w.topics) rows.push(de ? `- ${code(w.topics)}: eine Notiz pro Thema.` : `- ${code(w.topics)}: a note per topic.`)
  if (w.writing) rows.push(de ? `- ${code(w.writing)}: Entwürfe.` : `- ${code(w.writing)}: drafts.`)
  if (w.sources) rows.push(de ? `- ${code(w.sources)}: Quellen, wie sie kamen: PDFs, Artikel, Mitschriften. Claude liest sie nur.` : `- ${code(w.sources)}: sources as they came: PDFs, articles, transcripts. Claude only reads them.`)
  if (w.archive) rows.push(de ? `- ${code(w.archive)}: statt zu löschen.` : `- ${code(w.archive)}: instead of deleting.`)
  if (w.templates) rows.push(de ? `- ${code(w.templates)}: Vorlagen für neue Notizen.` : `- ${code(w.templates)}: templates for new notes.`)
  rows.push(de ? '- `CLAUDE.md`: die Hausregeln. Claude liest sie vor jedem Thread.' : '- `CLAUDE.md`: the house rules. Claude reads them before every thread.')
  rows.push(de ? '- `about-me.md`: wer du bist, für Claude. Ändere es jederzeit.' : '- `about-me.md`: who you are, for Claude. Change it any time.')
  if (ctx.lanesUi) rows.push(de ? '- `ui/`: Lanes UI, das Aussehen der Seiten, die Claude schreibt.' : '- `ui/`: Lanes UI, the look of the pages Claude writes.')

  const skills = SKILLS.filter((s) => ctx.skills.includes(s.id)).map((s) => `- \`/${s.id}\``)

  if (de) {
    return `# Hier anfangen

Willkommen. Diesen Ordner hat die Einrichtung von Lanes angelegt. Ändere, was du willst: Lanes setzt nichts davon voraus.

## So funktioniert es

Dieser Ordner ist dein Wiki, und Claude schreibt es mit dir. Claude vergisst jedes Gespräch, deine Notizen nicht.

- **Ablegen:** Gib Claude ein PDF, einen Link oder ein Meeting. Es legt die Quelle ab und schreibt, was zählt, in deine Notizen.
- **Fragen:** Stell eine Frage. Claude antwortet aus deinen Notizen und sagt, aus welchen. Eine gute Antwort wird selbst zur Notiz.
- **Aufräumen:** Ab und zu sucht Claude kaputte Links, Doppeltes und Veraltetes.

## Was wo liegt

${rows.join('\n')}

## Mit Claude arbeiten

Threads stehen links, Notizen rechts. Schreib unten links und drück ↵. Claude liest dabei die Notizen dieses Ordners und kann sie ändern.${skills.length ? `\n\nMit \`/\` rufst du deine Skills auf:\n\n${skills.join('\n')}` : ''}

## Die ersten Tasten

- ⌘K findet jeden Thread, jede Notiz und jede Aufgabe, und legt Neues an.
- ⌘N legt eine Notiz an. ⌘E schaltet eine Notiz zwischen Lesen und Schreiben.
- ⌘, öffnet die Einstellungen.
`
  }
  return `# Start here

Welcome. Lanes setup laid this folder out. Change anything you like: Lanes assumes none of it.

## How it works

This folder is your wiki, and Claude writes it with you. Claude forgets every conversation; your notes don't.

- **Add:** hand Claude a PDF, a link or a meeting. It files the source and writes what matters into your notes.
- **Ask:** ask a question. Claude answers from your notes and says which. A good answer becomes a note too.
- **Tidy:** now and then, Claude looks for broken links, doubles and old facts.

## What is where

${rows.join('\n')}

## Working with Claude

Threads are on the left, notes on the right. Write at the bottom left and press ↵. Claude reads the notes in this folder as it works, and can change them.${skills.length ? `\n\nType \`/\` for your skills:\n\n${skills.join('\n')}` : ''}

## Keys to start with

- ⌘K finds any thread, note or task, and makes new ones.
- ⌘N makes a note. ⌘E switches a note between reading and writing.
- ⌘, opens the settings.
`
}
