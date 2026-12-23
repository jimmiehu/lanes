import { k } from './i18n.ts'

/**
 * THE STARTER SKILLS setup offers: each a `SKILL.md` under the vault's
 * `.claude/skills/<id>/`, where the CLI finds it and Settings → Skills lists
 * it. Written in English, like everything Lanes says to Claude; each tells
 * Claude to answer in the language the person writes in. The folders they
 * name are the ones setup made, so a German vault's daily notes are in
 * `Tagesnotizen/` and its skill says so; a vault setup did not lay out is
 * named by role, and CLAUDE.md or the vault itself says where.
 */

export type SkillId = 'get-to-know-me' | 'add-source' | 'tidy-up' | 'daily-note' | 'inbox-sort' | 'weekly-review' | 'meeting-notes' | 'make-page'

export interface StarterSkill {
  id: SkillId
  /** What the Skills screen calls it, translated where it is shown. */
  label: string
  note: string
  /** Ticked to start when any of these is what Lanes is for — or always. */
  for: readonly string[] | 'always'
}

export const SKILLS: readonly StarterSkill[] = [
  {
    id: 'get-to-know-me',
    label: k('Get to know me'),
    note: k('Claude interviews you, one question at a time, and keeps what it learns in about-me.md. Run it again whenever things change.'),
    for: 'always'
  },
  {
    id: 'add-source',
    label: k('Add a source'),
    note: k('Files a PDF, a link or a meeting, writes what matters in it into your notes, and links it.'),
    for: 'always'
  },
  {
    id: 'tidy-up',
    label: k('Tidy up'),
    note: k('Finds broken links, doubles and notes that say different things, and suggests fixes.'),
    for: 'always'
  },
  {
    id: 'daily-note',
    label: k('Daily note'),
    note: k('Starts or continues today’s note, and carries over what was left open yesterday.'),
    for: ['journal', 'projects', 'studies']
  },
  {
    id: 'inbox-sort',
    label: k('Sort the inbox'),
    note: k('Goes through the inbox and suggests where each note belongs. Moves nothing until you say so.'),
    for: ['writing', 'research', 'projects']
  },
  {
    id: 'weekly-review',
    label: k('Weekly review'),
    note: k('Looks back over the week’s notes and threads, and writes a short review with what is next.'),
    for: ['projects', 'journal', 'studies']
  },
  {
    id: 'meeting-notes',
    label: k('Meeting notes'),
    note: k('Turns rough notes into a meeting note: who was there, what was decided, and the tasks.'),
    for: ['projects', 'tech']
  },
  {
    id: 'make-page',
    label: k('Make a page'),
    note: k('Writes an HTML page into the folder, drawn beside your notes: a plan, a board, an overview.'),
    for: ['pages', 'projects', 'research']
  }
]

/** The skills ticked to start, for what Lanes will be used for. */
export function startingSkills(uses: readonly string[]): SkillId[] {
  return SKILLS.filter((s) => s.for === 'always' || s.for.some((u) => uses.includes(u))).map((s) => s.id)
}

export interface Where {
  inbox: string | null
  projects: string | null
  daily: string | null
  people: string | null
  templates: string | null
  sources?: string | null
  meetings?: string | null
  archive?: string | null
  notes?: string | null
  topics?: string | null
  writing?: string | null
}

const dir = (name: string | null, role: string): string =>
  name ? `\`${name}/\`` : `the ${role} folder (CLAUDE.md or the vault itself says where; ask if there is none)`

const LANGUAGE = 'Answer in the language I write in.'

export function skillText(id: SkillId, ctx: { where: Where; lanesUi: boolean }): string {
  const w = ctx.where
  const head = (name: string, description: string): string => `---\nname: ${name}\ndescription: >\n  ${description}\n---\n\n`
  switch (id) {
    case 'get-to-know-me':
      return (
        head(
          'get-to-know-me',
          'Interview me about who I am, what I work on and how I like to work, then keep what you learned in about-me.md. Use when I ask to be interviewed, or say "get to know me".'
        ) +
        `# Get to know me

Interview me so you can help me better, then write what you learned into \`about-me.md\` at the root of this folder.

1. Read \`about-me.md\` and \`CLAUDE.md\` first. Never ask what is already there.
2. Ask one question at a time, short and plain. Eight questions at most; stop as soon as I say so.
3. Cover what is missing of: what I am working on now and what matters most this month; who I work with; how I plan, write and decide; what I want from you, and what annoys me; tools and routines I use; anything to stay away from.
4. After each answer, one line that shows you understood, then the next question. No advice yet.
5. At the end, list the changes you would make to \`about-me.md\`, then make them: keep my words and the headings, add to them, never remove what I wrote. A line in italics that only says what goes under a heading may be replaced.
6. Then suggest at most three next steps in Lanes that fit what you learned, such as a lane for a project, a skill, or a note to start.

${LANGUAGE}
`
      )
    case 'add-source':
      return (
        head(
          'add-source',
          'File a source (a PDF, a web page, a transcript, meeting notes) and work what matters in it into the notes. Use when I hand you a file or a link, or say "add this".'
        ) +
        `# Add a source

A source is something I collected: a PDF, an article, a transcript, rough meeting notes. You read it; the notes are where what it says lives.

1. Keep the source as it came${w.sources ? ` in \`${w.sources}/\`` : ''}, with a plain file name. Never change it afterwards.
2. Read it and tell me in three lines what it is and what is new in it, next to what the notes already say.
3. Write a short note about it${w.sources ? ` beside it in \`${w.sources}/\`` : ''}: what it is, the points that matter, and a link to the file.
4. Update the notes it touches (a project, a person, a topic): add what is new, with a link back to the source note. Where it says something different from a note, say so in both places; do not quietly overwrite.
5. List every note you made or changed, as links.

${LANGUAGE}
`
      )
    case 'tidy-up':
      return (
        head('tidy-up', 'Check the notes for broken links, doubles, gaps and notes that disagree, and suggest fixes. Use when I say "tidy up" or "check my notes".') +
        `# Tidy up

1. Look through the notes${w.archive ? `, leaving \`${w.archive}/\` aside` : ''}. Find: links to notes that are not there; two notes about the same thing; notes that say different things about the same fact; notes nothing links to; names and topics that come up often but have no note of their own.
2. Show what you found as a short table: what, where, what you suggest. Change nothing yet.
3. When I say yes (to all, or to the rows I name), make the changes. Merge doubles into one note and keep everything that was in both. ${w.archive ? `Move what is no longer needed to \`${w.archive}/\`; never delete.` : 'Never delete a note; ask me what to do with it.'}
4. Fix links that pointed to a note you moved or merged.
5. Say what changed, as links.

${LANGUAGE}
`
      )
    case 'daily-note':
      return (
        head('daily-note', "Start or continue today's daily note. Use when I say \"today\", \"daily note\", or want to jot down what is on today.") +
        `# Daily note

1. Today's note is \`YYYY-MM-DD.md\`, with today's date, in ${dir(w.daily, 'daily notes')}.
2. If it is there, read it and continue it. If not, make it${w.templates ? ` from \`${w.templates}/daily.md\`, with the weekday and date as its heading` : ', with the weekday and date as its heading and the sections Plan, Notes and Done'}.
3. Look at the most recent earlier daily note. Carry its unticked tasks over into Plan, and say which ones you carried.
4. Ask what is on today, in one line, unless I already said.
5. Keep it short: my words, not yours.

${LANGUAGE}
`
      )
    case 'inbox-sort':
      return (
        head('inbox-sort', 'Go through the inbox and suggest where each note belongs. Use when I say "sort the inbox" or "file my notes".') +
        `# Sort the inbox

1. List the notes in ${dir(w.inbox, 'inbox')}, oldest first.
2. For each, suggest one place: a project folder${w.projects ? ` under \`${w.projects}/\`` : ''}, ${w.people ? `\`${w.people}/\` for a note about a person` : 'a person’s note'}, merge into an existing note, or keep it in the inbox. One short reason each.
3. Show it as a table: note, where, why. Move nothing yet.
4. When I say yes (to all, or to the rows I name), move the notes, and update links to them in other notes so nothing breaks.
5. Say what moved and what stayed.

${LANGUAGE}
`
      )
    case 'weekly-review':
      return (
        head('weekly-review', 'Look back over the week and write a short review. Use when I ask for a weekly review, or "how was my week".') +
        `# Weekly review

1. Read this week's daily notes${w.daily ? ` in \`${w.daily}/\`` : ''} and the notes changed in the last seven days.
2. Write a review note${w.daily ? ` in \`${w.daily}/\`` : ''} named \`YYYY-Www review.md\` (ISO week): what got done, what moved, what is stuck, and three things for next week.
3. Link the notes you mention. Keep it under a page.
4. Ask me one question that would make next week better, and add my answer to the note.

${LANGUAGE}
`
      )
    case 'meeting-notes':
      return (
        head('meeting-notes', 'Turn rough notes from a meeting into a clean meeting note with decisions and tasks. Use when I paste or point to meeting notes.') +
        `# Meeting notes

1. Take the rough notes I give you, or the note I name.
2. Write a meeting note with: title and date, who was there${w.people ? ` (link their notes in \`${w.people}/\` when there is one)` : ''}, what was decided, open questions, and tasks as \`- [ ]\` with who and when.
3. Put it ${w.projects ? `in the project's folder under \`${w.projects}/\` when the meeting belongs to one, otherwise beside the notes I gave you` : 'beside the notes I gave you'}.
4. Keep my wording for decisions. Do not invent tasks nobody said.

${LANGUAGE}
`
      )
    case 'make-page':
      return (
        head('make-page', 'Make an HTML page in this folder: a plan, a board, an overview, a dashboard. Use when I ask for a page, a board or a visual overview.') +
        `# Make a page

Lanes draws \`.html\` files of this folder beside the notes. A page is one file.

1. Ask in one line what the page is for, unless I said.
2. ${ctx.lanesUi ? 'Read `ui/README.md` first and follow it: pages link `/ui/lanes-ui.css` and `/ui/lanes-ui.js`, use a kind when one fits, and hold only their data.' : 'If there is a `ui/README.md` at the root, read it and follow it. Otherwise keep the page plain: system fonts, one column, no outside requests.'}
3. Save it where it belongs${w.projects ? ` (a project's page in its folder under \`${w.projects}/\`)` : ''}, and link it from the note it belongs to.
4. The page reads only files in this folder. It makes no web requests.
5. Say where you saved it, as a link.

${LANGUAGE}
`
      )
  }
}
