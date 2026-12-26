// On Task from the command line. It's mainly here so Claude can look at your
// calendar, or change it, when you ask. Run it on its own to see what it can do.

import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util'
import { addDays, addMonths, formatDay, getToday, isRealDay, type Day } from '../src/lib/dates.ts'
import { fetchEverything, toCsv, toJson, type Everything } from '../src/storage/export.ts'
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
  export <file>             Save every task to a new .csv or .json file

Options for add and edit:

  --day <day>               today, tomorrow, 2026-12-24, or none for the Anytime list
  --colour <colour>         red, orange, yellow or none
  --notes <text>            Replaces any notes already there
  --subtask <text>          Adds a subtask. Can be repeated

Only for edit. Subtasks go by their number in show, and these can be repeated:

  --name <text>             Rename the task
  --check <number>          Mark a subtask as done
  --uncheck <number>        Mark a subtask as not done
  --remove-subtask <number> Remove a subtask`

interface Options {
  json?: boolean
  name?: string
  day?: string
  colour?: string
  notes?: string
  subtask?: string[]
  check?: string[]
  uncheck?: string[]
  'remove-subtask'?: string[]
}

interface Command {
  options: ParseArgsOptionsConfig
  run: (store: Store, words: string[], options: Options) => Promise<void>
}

const one = { type: 'string' } as const
const many = { type: 'string', multiple: true } as const
const yes = { type: 'boolean' } as const
const details = { day: one, colour: one, notes: one, subtask: many }

const COMMANDS = new Map<string, Command>([
  ['list', { options: { json: yes }, run: list }],
  ['show', { options: { json: yes }, run: show }],
  ['add', { options: details, run: add }],
  ['edit', { options: { ...details, name: one, check: many, uncheck: many, 'remove-subtask': many }, run: edit }],
  ['done', { options: {}, run: (store, ids) => setDone(store, ids, true) }],
  ['undone', { options: {}, run: (store, ids) => setDone(store, ids, false) }],
  ['delete', { options: {}, run: remove }],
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

async function list(store: Store, [when]: string[], { json }: Options) {
  const wanted: Which[] = when ? [readWhen(when)] : [readWhen('week'), 'anytime']
  const tasks = (await Promise.all(wanted.map((which) => fetchTasks(store, which)))).flat()
  if (json) console.log(JSON.stringify(tasks, null, 2))
  else if (tasks.length === 0) console.log('No tasks.')
  else printList(tasks)
}

async function show(store: Store, ids: string[], { json }: Options) {
  const tasks = await findTasks(store, ids)
  if (json) console.log(JSON.stringify(tasks, null, 2))
  else tasks.forEach(printInFull)
}

async function add(store: Store, words: string[], options: Options) {
  const subtasks = (options.subtask ?? []).map(newSubtask)
  checkSubtasks(subtasks)
  const { id, saved } = addTask(store, { title: readName(words.join(' ')), subtasks, ...readDetails(options) })
  await saved
  printList(await findTasks(store, [id]))
}

async function edit(store: Store, ids: string[], options: Options) {
  if (ids.length > 1) throw new Error('Only one task can be edited at a time. Put quotes around text with spaces.')
  const [task] = await findTasks(store, ids)
  const changes = readDetails(options)
  if (options.name !== undefined) changes.title = readName(options.name)
  if (changes.date !== undefined && changes.date !== task!.date) changes.order = Date.now() // last on its new day
  if (options.subtask || options.check || options.uncheck || options['remove-subtask']) {
    changes.subtasks = editSubtasks(task!.subtasks, options)
  }
  if (Object.keys(changes).length === 0) throw new Error('Nothing to change. Say what with an option, like --day tomorrow.')
  await updateTask(store, task!.id, changes)
  printList(await findTasks(store, ids))
}

async function setDone(store: Store, ids: string[], done: boolean) {
  await findTasks(store, ids)
  for (const id of ids) await updateTask(store, id, { done })
  printList(await findTasks(store, ids))
}

async function remove(store: Store, ids: string[]) {
  for (const task of await findTasks(store, ids)) {
    await deleteTask(store, task.id)
    console.log('Deleted this task. Here’s everything that was in it:')
    printInFull(task)
  }
}

async function exportAll(store: Store, [file = '']: string[]) {
  const formats: Record<string, (everything: Everything) => string> = { '.csv': toCsv, '.json': toJson }
  const format = formats[extname(file)]
  if (!format) throw new Error('Give a file name that ends in .csv or .json.')
  const everything = await fetchEverything(store)
  await writeFile(file, format(everything), { flag: 'wx', mode: 0o600 }) // never replaces a file that's already there
  console.log(`Saved ${count(everything.tasks.length, 'task')} to ${file}.`)
}

// ---------- Reading what was typed ----------

function readWhen(text: string): Which {
  if (text === 'anytime' || text === 'all') return text
  if (text === 'week') return { from: getToday(), to: addDays(getToday(), 6) }
  if (isRealDay(`${text}-01`)) return { from: `${text}-01`, to: addDays(`${addMonths(text, 1)}-01`, -1) }
  const [from, to] = text.split('..').map(readDay)
  return { from: from!, to: to ?? from! }
}

function readDay(text: string): Day {
  if (text === 'today') return getToday()
  if (text === 'tomorrow') return addDays(getToday(), 1)
  if (isRealDay(text)) return text
  throw new Error(`“${text}” isn’t a day. Use today, tomorrow or a date like ${getToday()}.`)
}

function readColour(text: string): Color | null {
  if (text === 'none') return null
  const color = COLORS.find((color) => color === text)
  if (!color) throw new Error(`“${text}” isn’t one of the colours: ${COLORS.join(', ')} or none.`)
  return color
}

function readName(text: string): string {
  const name = text.replace(/\s+/g, ' ').trim()
  if (!name) throw new Error('It needs a name.')
  if (name.length > MAX_TITLE) throw new Error(`That name is too long. The limit is ${MAX_TITLE} characters.`)
  return name
}

/** The options that work the same for add and edit. */
function readDetails({ day, colour, notes }: Options): Partial<TaskFields> {
  const details: Partial<TaskFields> = {}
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

// ---------- Showing tasks ----------

function printList(tasks: Task[]) {
  let heading = ''
  for (const task of tasks) {
    const day = describeDay(task.date)
    if (day !== heading) console.log(heading ? `\n${day}` : day)
    heading = day

    const extras = [
      task.color,
      task.subtasks.length > 0 && `${task.subtasks.filter(({ done }) => done).length}/${task.subtasks.length} subtasks done`,
      task.notes && 'has notes',
    ].filter(Boolean)
    console.log(`  ${task.id}  ${box(task)} ${task.title}${extras.length > 0 ? `  (${extras.join(', ')})` : ''}`)
  }
}

function printInFull(task: Task) {
  console.log(`
${box(task)} ${task.title}
  Id: ${task.id}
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

function describeDay(day: Day | null): string {
  if (!day) return 'Anytime'
  return `${formatDay(day)}, ${day.slice(0, 4)}${day === getToday() ? ' (today)' : ''}`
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
