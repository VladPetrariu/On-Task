// On Task from the command line. It's mainly here so Claude can look at your
// calendar, or change it, when you ask. Run it on its own to see what it can do.

import { spawn, spawnSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util'
import { addDays, addMonths, formatDay, getToday, isRealDay, type Day } from '../src/lib/dates.ts'
import {
  addCalendar,
  calendarOf,
  fetchCalendars,
  MAX_CALENDAR_NAME,
  type Calendar,
} from '../src/storage/calendars.ts'
import { fetchEverything, toCsv, toJson, type Everything } from '../src/storage/export.ts'
import {
  addNote,
  fetchNote,
  fetchNotes,
  MAX_NOTE_TEXT,
  MAX_NOTE_TITLE,
  newNoteId,
  updateNote,
  type Note,
  type NoteFields,
} from '../src/storage/notes.ts'
import { connect, disconnect, openStore } from '../src/storage/session.ts'
import {
  addTask,
  COLORS,
  deleteTask,
  fetchTask,
  fetchTasks,
  MAX_NOTES,
  MAX_SUBTASKS,
  MAX_TITLE,
  updateTask,
  type Color,
  type Store,
  type Subtask,
  type Task,
  type TaskFields,
  type Which,
} from '../src/storage/tasks.ts'

const HELP = `On Task from the command line.

  node cli/calendar.ts <command>

  connect                   Allow this computer to use your calendar (once)
  disconnect                Make this computer forget that

  list [when] [--json]      See tasks. "when" can be today, tomorrow, week (the next
                            7 days), 2026-12-24, 2026-12-24..2026-12-31, 2026-12,
                            anytime or all. Leave it out for week plus anytime
  show <id> [--json]        See everything about one task
  add <name>                Add a task, to the Anytime list unless you give a day
  edit <id>                 Change a task
  done <id>...              Mark tasks as done
  undone <id>...            Mark tasks as not done
  delete <id>...            Delete tasks. This can't be undone

  calendars [--json]        See your calendars. Each has its own tasks
  add-calendar <name>       Add a calendar

  notes [--json]            See your notes, which aren't about any task
  show-note <id> [--json]   Read a note
  add-note <title>          Add a note
  edit-note <id>            Change a note

  export <file>             Save everything to a new .json file, or your tasks to a .csv

Calendars and notes can be deleted in the app, where that can be undone.

Option for list, add and edit:

  --calendar <name>         Only this calendar. Without it, list shows every calendar and
                            add uses the first one

Options for add and edit:

  --day <day>               today, tomorrow, 2026-12-24, or none for the Anytime list
  --colour <colour>         ${COLORS.join(', ')} or none
  --notes <text>            Replaces any notes already there
  --subtask <text>          Adds a subtask. Can be repeated

Only for edit. Subtasks go by their number in show, and these can be repeated:

  --name <text>             Rename the task
  --check <number>          Mark a subtask as done
  --uncheck <number>        Mark a subtask as not done
  --remove-subtask <number> Remove a subtask

Options for add-note and edit-note:

  --text <text>             Replaces any text already there
  --append <text>           Adds a line at the end. Only for edit-note
  --title <text>            Changes the title. Only for edit-note

Text that starts with a dash needs an equals sign: --text="- milk"`

interface Options {
  json?: boolean
  calendar?: string
  name?: string
  day?: string
  colour?: string
  notes?: string
  subtask?: string[]
  check?: string[]
  uncheck?: string[]
  'remove-subtask'?: string[]
  title?: string
  text?: string
  append?: string
}

interface Command {
  options: ParseArgsOptionsConfig
  run: (store: Store, words: string[], options: Options) => Promise<void>
}

const one = { type: 'string' } as const
const many = { type: 'string', multiple: true } as const
const yes = { type: 'boolean' } as const
const details = { calendar: one, day: one, colour: one, notes: one, subtask: many }

// By the computer's own clock. Node brings its own time zone rules, and older ones can be an hour off,
// which around midnight is a whole day.
const clock = spawnSync('date', ['+%F'], { encoding: 'utf8' }).stdout?.trim()
const today: Day = clock && isRealDay(clock) ? clock : getToday() // Windows has no such command

const COMMANDS = new Map<string, Command>([
  ['list', { options: { json: yes, calendar: one }, run: list }],
  ['show', { options: { json: yes }, run: show }],
  ['add', { options: details, run: add }],
  ['edit', { options: { ...details, name: one, check: many, uncheck: many, 'remove-subtask': many }, run: edit }],
  ['done', { options: {}, run: (store, ids) => setDone(store, ids, true) }],
  ['undone', { options: {}, run: (store, ids) => setDone(store, ids, false) }],
  ['delete', { options: {}, run: remove }],
  ['calendars', { options: { json: yes }, run: listCalendars }],
  ['add-calendar', { options: {}, run: makeCalendar }],
  ['notes', { options: { json: yes }, run: listNotes }],
  ['show-note', { options: { json: yes }, run: showNote }],
  ['add-note', { options: { text: one }, run: makeNote }],
  ['edit-note', { options: { title: one, text: one, append: one }, run: editNote }],
  ['export', { options: {}, run: exportAll }],
])

async function main([name = 'help', ...args]: string[]) {
  if (name === 'help' || name === '--help') return console.log(HELP)
  if (name === 'connect') return connectToApp(args.includes('--no-open'))
  if (name === 'disconnect') {
    await disconnect()
    return console.log('This computer can no longer use your calendar.')
  }

  const command = COMMANDS.get(name)
  if (!command) throw new Error(`There’s no “${name}” command. Run this without one to see them all.`)
  const { positionals, values } = parseArgs({ args, options: command.options, allowPositionals: true })
  giveUpAfter(30)
  const { store, close } = await openStore()
  try {
    await command.run(store, positionals, values)
  } finally {
    await close()
  }
}

// ---------- Commands ----------

async function connectToApp(noBrowser: boolean) {
  await connect((link) => {
    console.log(`Click Connect in On Task to finish. If it didn’t open, go to:\n${link}`)
    if (!noBrowser) openInBrowser(link)
  })
  const { store, email, close } = await openStore()
  const { length } = await fetchTasks(store, 'all')
  await close()
  console.log(`Connected to ${email}, which has ${count(length, 'task')}.`)
}

async function list(store: Store, [when]: string[], { json, calendar }: Options) {
  const wanted: Which[] = when ? [readWhen(when)] : [readWhen('week'), 'anytime']
  const calendars = await fetchCalendars(store)
  const only = calendar === undefined ? null : findCalendar(calendars, calendar)
  const found = (await Promise.all(wanted.map((which) => fetchTasks(store, which)))).flat()
  const tasks = found.filter((task) => !only || calendarOf(task, calendars) === only)
  if (json) console.log(JSON.stringify(tasks, null, 2))
  else if (tasks.length === 0) console.log('No tasks.')
  else printList(tasks, calendars)
}

async function show(store: Store, ids: string[], { json }: Options) {
  const tasks = await findTasks(store, ids)
  const calendars = await fetchCalendars(store)
  if (json) console.log(JSON.stringify(tasks, null, 2))
  else tasks.forEach((task) => printInFull(task, calendars))
}

async function add(store: Store, words: string[], options: Options) {
  const calendars = await fetchCalendars(store)
  const subtasks = (options.subtask ?? []).map(newSubtask)
  checkSubtasks(subtasks)
  const title = readName(words.join(' '))
  const { id, saved } = addTask(store, { title, subtasks, ...readDetails(options, calendars) })
  await saved
  printList(await findTasks(store, [id]), calendars)
}

async function edit(store: Store, ids: string[], options: Options) {
  if (ids.length > 1) throw new Error('Only one task can be edited at a time. Put quotes around text with spaces.')
  const [task] = await findTasks(store, ids)
  const calendars = await fetchCalendars(store)
  const changes = readDetails(options, calendars)
  if (options.name !== undefined) changes.title = readName(options.name)
  const isMoved =
    (changes.date !== undefined && changes.date !== task!.date) ||
    (changes.calendar !== undefined && changes.calendar !== task!.calendar)
  if (isMoved) changes.order = Date.now() // last in its new place
  if (options.subtask || options.check || options.uncheck || options['remove-subtask']) {
    changes.subtasks = editSubtasks(task!.subtasks, options)
  }
  if (Object.keys(changes).length === 0) throw new Error('Nothing to change. Say what with an option, like --day tomorrow.')
  await updateTask(store, task!.id, changes)
  printList(await findTasks(store, ids), calendars)
}

async function setDone(store: Store, ids: string[], done: boolean) {
  await findTasks(store, ids)
  for (const id of ids) await updateTask(store, id, { done })
  printList(await findTasks(store, ids), await fetchCalendars(store))
}

async function remove(store: Store, ids: string[]) {
  const tasks = await findTasks(store, ids)
  const calendars = await fetchCalendars(store)
  for (const task of tasks) {
    await deleteTask(store, task.id)
    console.log('Deleted this task. Here’s everything that was in it:')
    printInFull(task, calendars)
  }
}

async function listCalendars(store: Store, _: string[], { json }: Options) {
  const calendars = await fetchCalendars(store)
  if (json) return console.log(JSON.stringify(calendars, null, 2))
  const tasks = await fetchTasks(store, 'all')
  for (const calendar of calendars) {
    const inside = tasks.filter((task) => calendarOf(task, calendars) === calendar)
    console.log(`${calendar.name}  (${count(inside.length, 'task')})`)
  }
}

async function makeCalendar(store: Store, words: string[]) {
  const name = readName(words.join(' '), MAX_CALENDAR_NAME)
  const calendars = await fetchCalendars(store)
  if (calendars.some((calendar) => isSameName(calendar.name, name))) throw new Error(`You already have a calendar called “${name}”.`)
  await addCalendar(store, name).saved
  console.log(`Added the calendar “${name}”. Put tasks in it with --calendar "${name}".`)
}

async function listNotes(store: Store, _: string[], { json }: Options) {
  const notes = await fetchNotes(store)
  if (json) console.log(JSON.stringify(notes, null, 2))
  else if (notes.length === 0) console.log('No notes.')
  else notes.forEach((note) => console.log(`  ${note.id}  ${nameOf(note)}`))
}

async function showNote(store: Store, ids: string[], { json }: Options) {
  const note = await findNote(store, ids)
  if (json) console.log(JSON.stringify(note, null, 2))
  else console.log(`${nameOf(note)}\n  Id: ${note.id}\n\n${note.text}`)
}

async function makeNote(store: Store, words: string[], { text = '' }: Options) {
  const title = readName(words.join(' '), MAX_NOTE_TITLE)
  const id = newNoteId(store)
  await addNote(store, id, { title, text: checkText(text) })
  await showNote(store, [id], {})
}

async function editNote(store: Store, ids: string[], { title, text, append }: Options) {
  const note = await findNote(store, ids)
  const changes: Partial<NoteFields> = {}
  if (title !== undefined) changes.title = readName(title, MAX_NOTE_TITLE)
  if (text !== undefined) changes.text = text
  if (append !== undefined) changes.text = [changes.text ?? note.text, append].filter(Boolean).join('\n')
  if (Object.keys(changes).length === 0) throw new Error('Nothing to change. Say what with --title, --text or --append.')
  if (changes.text !== undefined) checkText(changes.text)
  await updateNote(store, note.id, changes)
  await showNote(store, ids, {})
}

async function exportAll(store: Store, [file = '']: string[]) {
  const formats: Record<string, (everything: Everything) => string> = { '.csv': toCsv, '.json': toJson }
  const format = formats[extname(file)]
  if (!format) throw new Error('Give a file name that ends in .csv or .json.')
  const everything = await fetchEverything(store)
  await writeFile(file, format(everything), { flag: 'wx', mode: 0o600 }) // never replaces a file that's already there
  const tasks = count(everything.tasks.length, 'task')
  const notes = count(everything.notes.length, 'note')
  console.log(`Saved ${format === toCsv ? tasks : `${tasks} and ${notes}`} to ${file}.`)
}

// ---------- Reading what was typed ----------

function readWhen(text: string): Which {
  if (text === 'anytime' || text === 'all') return text
  if (text === 'week') return { from: today, to: addDays(today, 6) }
  if (isRealDay(`${text}-01`)) return { from: `${text}-01`, to: addDays(`${addMonths(text, 1)}-01`, -1) }
  const [from, to] = text.split('..').map(readDay)
  return { from: from!, to: to ?? from! }
}

function readDay(text: string): Day {
  if (text === 'today') return today
  if (text === 'tomorrow') return addDays(today, 1)
  if (isRealDay(text)) return text
  throw new Error(`“${text}” isn’t a day. Use today, tomorrow or a date like ${today}.`)
}

function readColour(text: string): Color | null {
  if (text === 'none') return null
  const color = COLORS.find((color) => color === text)
  if (!color) throw new Error(`“${text}” isn’t one of the colours: ${COLORS.join(', ')} or none.`)
  return color
}

function readName(text: string, limit = MAX_TITLE): string {
  const name = text.replace(/\s+/g, ' ').trim()
  if (!name) throw new Error('It needs a name.')
  if (name.length > limit) throw new Error(`That name is too long. The limit is ${limit} characters.`)
  return name
}

function checkText(text: string): string {
  if (text.length > MAX_NOTE_TEXT) throw new Error(`That’s too long for a note. The limit is ${MAX_NOTE_TEXT} characters.`)
  return text
}

function isSameName(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase()
}

function findCalendar(calendars: Calendar[], text: string): Calendar {
  const found = calendars.filter(({ name }) => isSameName(name, text.trim()))
  if (found.length === 1) return found[0]!
  if (found.length > 1) throw new Error(`You have ${found.length} calendars called “${text}”. Rename one in the app first.`)
  throw new Error(`There’s no calendar called “${text}”. You have: ${calendars.map(({ name }) => name).join(', ')}.`)
}

/** The options that work the same for add and edit. */
function readDetails({ calendar, day, colour, notes }: Options, calendars: Calendar[]): Partial<TaskFields> {
  const details: Partial<TaskFields> = {}
  if (calendar !== undefined) details.calendar = findCalendar(calendars, calendar).id
  if (day !== undefined) details.date = day === 'none' ? null : readDay(day)
  if (colour !== undefined) details.color = readColour(colour)
  if (notes !== undefined) {
    if (notes.length > MAX_NOTES) throw new Error(`Those notes are too long. The limit is ${MAX_NOTES} characters.`)
    details.notes = notes
  }
  return details
}

function newSubtask(text: string): Subtask {
  return { id: crypto.randomUUID(), title: readName(text), done: false }
}

function editSubtasks(subtasks: Subtask[], options: Options): Subtask[] {
  const read = (numbers: string[] = []) =>
    numbers.map((number) => {
      const subtask = subtasks[Number(number) - 1]
      if (!subtask) throw new Error(`There’s no subtask ${number}. This task has ${count(subtasks.length, 'subtask')}.`)
      return subtask
    })
  const checked = read(options.check)
  const unchecked = read(options.uncheck)
  const removed = read(options['remove-subtask'])

  const result = subtasks
    .filter((subtask) => !removed.includes(subtask))
    .map((subtask) => ({
      ...subtask,
      done: checked.includes(subtask) || (subtask.done && !unchecked.includes(subtask)),
    }))
    .concat((options.subtask ?? []).map(newSubtask))
  checkSubtasks(result)
  return result
}

function checkSubtasks(subtasks: Subtask[]) {
  if (subtasks.length > MAX_SUBTASKS) throw new Error(`A task can have up to ${MAX_SUBTASKS} subtasks.`)
}

/** Loads the tasks, or stops before anything is changed if one of them doesn't exist. */
function findTasks(store: Store, ids: string[]): Promise<Task[]> {
  if (ids.length === 0) throw new Error('Which task? Give the id that list shows in front of it.')
  return Promise.all(
    ids.map(async (id) => {
      const task = await fetchTask(store, id)
      if (!task) throw new Error(`There’s no task with the id ${id}.`)
      return task
    }),
  )
}

async function findNote(store: Store, [id, ...others]: string[]): Promise<Note> {
  if (!id) throw new Error('Which note? Give the id that notes shows in front of it.')
  if (others.length > 0) throw new Error('Only one note at a time. Put quotes around text with spaces.')
  const note = await fetchNote(store, id)
  if (!note) throw new Error(`There’s no note with the id ${id}.`)
  return note
}

// ---------- Showing things ----------

function printList(tasks: Task[], calendars: Calendar[]) {
  let heading = ''
  for (const task of tasks) {
    const day = describeDay(task.date)
    if (day !== heading) console.log(heading ? `\n${day}` : day)
    heading = day

    const extras = [
      calendars.length > 1 && `in ${calendarOf(task, calendars).name}`,
      task.color,
      task.subtasks.length > 0 && `${task.subtasks.filter(({ done }) => done).length}/${task.subtasks.length} subtasks done`,
      task.notes && 'has notes',
    ].filter(Boolean)
    console.log(`  ${task.id}  ${box(task)} ${task.title}${extras.length > 0 ? `  (${extras.join(', ')})` : ''}`)
  }
}

function printInFull(task: Task, calendars: Calendar[]) {
  console.log(`
${box(task)} ${task.title}
  Id: ${task.id}
  Calendar: ${calendarOf(task, calendars).name}
  Day: ${describeDay(task.date)}
  Colour: ${task.color ?? 'none'}`)
  if (task.subtasks.length > 0) {
    console.log('  Subtasks:')
    task.subtasks.forEach((subtask, index) => console.log(`    ${index + 1}. ${box(subtask)} ${subtask.title}`))
  }
  if (task.notes) console.log(`  Notes:\n${task.notes.replace(/^/gm, '    ')}`)
}

function box({ done }: { done: boolean }): string {
  return done ? '[x]' : '[ ]'
}

function nameOf({ title, text }: Note): string {
  return title || `Untitled: ${text.trim().split('\n')[0]!.slice(0, 60)}`
}

function describeDay(day: Day | null): string {
  if (!day) return 'Anytime'
  return `${formatDay(day)}, ${day.slice(0, 4)}${day === today ? ' (today)' : ''}`
}

function count(number: number, thing: string): string {
  return `${number} ${thing}${number === 1 ? '' : 's'}`
}

// ---------- Running ----------

function openInBrowser(link: string) {
  const [program, ...args] =
    process.platform === 'darwin' ? ['open'] : process.platform === 'win32' ? ['cmd', '/c', 'start', ''] : ['xdg-open']
  spawn(program!, [...args, link], { stdio: 'ignore', detached: true })
    .on('error', () => {}) // the link is printed too
    .unref()
}

/** Firestore keeps trying for as long as it takes. A command shouldn't. */
function giveUpAfter(seconds: number) {
  setTimeout(() => {
    console.error(`Firebase didn’t answer within ${seconds} seconds. Check what was saved before trying again.`)
    process.exit(1)
  }, seconds * 1000).unref()
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
