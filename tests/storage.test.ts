// Runs against the local Firebase emulator, with the real privacy rules loaded.

import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, serverTimestamp, setDoc, setLogLevel, type Firestore } from 'firebase/firestore'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import {
  addCalendar,
  deleteCalendar,
  fetchCalendars,
  fetchTasksIn,
  renameCalendar,
  restoreCalendar,
  watchCalendars,
  type Calendar,
} from '../src/storage/calendars.ts'
import {
  addNote,
  deleteNote,
  fetchNote,
  fetchNotes,
  newNoteId,
  restoreNote,
  updateNote,
  watchNotes,
  type Note,
} from '../src/storage/notes.ts'
import {
  addTask,
  COLORS,
  deleteTask,
  fetchTask,
  fetchTasks,
  restoreTask,
  updateTask,
  watchTasks,
  type NewTask,
  type Store,
  type Task,
} from '../src/storage/tasks.ts'

setLogLevel('error')

const emulator = await initializeTestEnvironment({
  projectId: 'demo-on-task',
  firestore: { host: 'localhost', port: 8085, rules: readFileSync('firestore.rules', 'utf8') },
})

let people = 0
/** A fresh account with nothing in it. */
function newPerson(): Store {
  const userId = `storage-test-${process.pid}-${people++}`
  return { userId, db: emulator.authenticatedContext(userId).firestore() as unknown as Firestore }
}

async function add(store: Store, task: NewTask): Promise<string> {
  const { id, saved } = addTask(store, task)
  await saved
  return id
}

/** For lists that are being watched, which can hear about a change a moment after it's saved. */
async function eventually(read: () => unknown, expected: unknown) {
  for (let i = 0; i < 200 && !isDeepStrictEqual(read(), expected); i++) await setTimeout(10)
  assert.deepEqual(read(), expected)
}

before(() => assert.ok(emulator))
after(() => emulator.cleanup())

test('a new task starts with sensible defaults', async () => {
  const me = newPerson()
  const id = await add(me, { title: 'Water plants', date: '2026-12-24' })
  const { createdAt, updatedAt, order, ...rest } = (await fetchTask(me, id))!
  assert.deepEqual(rest, {
    id,
    calendar: 'main',
    title: 'Water plants',
    date: '2026-12-24',
    color: null,
    done: false,
    notes: '',
    subtasks: [],
  })
  assert.ok(Date.parse(createdAt) && Date.parse(updatedAt) && order > 0)
})

test('tasks load by day range, and tasks without a day are the Anytime list', async () => {
  const me = newPerson()
  await add(me, { title: 'New Year', date: '2027-01-01' })
  await add(me, { title: 'Second', date: '2026-12-31', order: 2 })
  await add(me, { title: 'First', date: '2026-12-31', order: 1 })
  await add(me, { title: 'Learn guitar' })

  const titles = async (which: Parameters<typeof fetchTasks>[1]) =>
    (await fetchTasks(me, which)).map((task) => task.title)

  assert.deepEqual(await titles({ from: '2026-12-01', to: '2026-12-31' }), ['First', 'Second'])
  assert.deepEqual(await titles('anytime'), ['Learn guitar'])
  assert.deepEqual(await titles('all'), ['First', 'Second', 'New Year', 'Learn guitar'])
})

test('watching a month reports adding, moving away and deleting', async () => {
  const me = newPerson()
  let shown: Task[] = []
  const stop = watchTasks(
    me,
    { from: '2026-12-01', to: '2026-12-31' },
    (tasks) => (shown = tasks),
    assert.ifError,
  )
  const titles = () => shown.map((task) => task.title)

  const dentist = await add(me, { title: 'Dentist', date: '2026-12-10' })
  const laundry = await add(me, { title: 'Laundry', date: '2026-12-11' })
  await eventually(titles, ['Dentist', 'Laundry'])

  await updateTask(me, dentist, { date: '2027-01-10' })
  await eventually(titles, ['Laundry'])

  await deleteTask(me, laundry)
  await eventually(titles, [])
  stop()
})

test('every colour can be saved', async () => {
  const me = newPerson()
  for (const color of [...COLORS, null]) {
    const id = await add(me, { title: 'Paint', color })
    assert.equal((await fetchTask(me, id))?.color, color)
  }
})

test('undoing a delete brings the same task back', async () => {
  const me = newPerson()
  const id = await add(me, {
    title: 'Essay',
    date: '2026-12-15',
    color: 'red',
    notes: 'Two pages',
    subtasks: [{ id: 's', title: 'Outline', done: true }],
  })
  const original = (await fetchTask(me, id))!
  await deleteTask(me, id)
  assert.equal(await fetchTask(me, id), null)

  await restoreTask(me, original)
  const restored = (await fetchTask(me, id))!
  assert.deepEqual({ ...restored, updatedAt: '' }, { ...original, updatedAt: '' })
})

test('a task from before there were calendars is in the main one, and still works', async () => {
  const me = newPerson()
  await setDoc(doc(me.db, 'users', me.userId, 'tasks', 'old'), {
    title: 'From before',
    date: null,
    color: null,
    done: false,
    notes: '',
    subtasks: [],
    order: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  assert.equal((await fetchTask(me, 'old'))?.calendar, 'main')
  await updateTask(me, 'old', { done: true })

  const { id } = addCalendar(me, 'School')
  await updateTask(me, 'old', { calendar: id })
  assert.equal((await fetchTask(me, 'old'))?.calendar, id)
})

test('the main calendar is always there and comes first, even once it’s renamed', async () => {
  const me = newPerson()
  let shown: string[] = []
  const stop = watchCalendars(me, (calendars) => (shown = calendars.map(({ name }) => name)), assert.ifError)
  assert.deepEqual((await fetchCalendars(me)).map(({ id, name }) => [id, name]), [['main', 'My calendar']])

  await addCalendar(me, 'School').saved
  await addCalendar(me, 'Film').saved
  let [main, school] = await fetchCalendars(me)
  await renameCalendar(me, main!, 'Home')
  await renameCalendar(me, school!, 'Uni')
  assert.deepEqual((await fetchCalendars(me)).map(({ name }) => name), ['Home', 'Uni', 'Film'])
  await eventually(() => shown, ['Home', 'Uni', 'Film'])
  stop()
})

test('a new calendar keeps its place in the list once it reaches the server', async () => {
  const me = newPerson()
  const times = new Set<string>()
  const remember = (calendars: Calendar[]) => {
    for (const { id, createdAt } of calendars) if (id !== 'main') times.add(createdAt)
  }
  const stop = watchCalendars(me, remember, assert.ifError)
  await addCalendar(me, 'School').saved
  await fetchCalendars(me)
  await eventually(() => times.size, 1)
  stop()
})

test('deleting a calendar takes its tasks with it, and undoing that brings them back', async () => {
  const me = newPerson()
  const { id, saved } = addCalendar(me, 'School')
  await saved
  await addCalendar(me, 'Film').saved
  const kept = await add(me, { title: 'At home' })
  // More than fit in one go.
  await Promise.all(Array.from({ length: 401 }, (_, order) => add(me, { calendar: id, title: `Task ${order}`, order })))
  const before = await fetchTasks(me, 'all')

  const [, school] = await fetchCalendars(me)
  const tasks = await fetchTasksIn(me, school!)
  assert.equal(tasks.length, 401)
  await deleteCalendar(me, school!, tasks)
  assert.deepEqual((await fetchCalendars(me)).map(({ name }) => name), ['My calendar', 'Film'])
  assert.deepEqual((await fetchTasks(me, 'all')).map((task) => task.id), [kept])

  await restoreCalendar(me, school!, tasks)
  assert.deepEqual((await fetchCalendars(me)).map(({ name }) => name), ['My calendar', 'School', 'Film'])
  const plain = (all: Task[]) => all.map((task) => ({ ...task, updatedAt: '' }))
  assert.deepEqual(plain(await fetchTasks(me, 'all')), plain(before))
})

test('notes can be written, changed, deleted and brought back', async () => {
  const me = newPerson()
  let shown: Note[] = []
  const stop = watchNotes(me, (notes) => (shown = notes), assert.ifError)
  const id = newNoteId(me)
  assert.equal(await fetchNote(me, id), null)

  await addNote(me, id, { title: 'Films to see' })
  await addNote(me, newNoteId(me), { text: 'No title' })
  await updateNote(me, id, { text: 'Amélie 🎬' })
  await eventually(() => shown.map(({ title, text }) => [title, text]), [['Films to see', 'Amélie 🎬'], ['', 'No title']])

  const original = (await fetchNote(me, id))!
  await deleteNote(me, id)
  assert.deepEqual((await fetchNotes(me)).map(({ text }) => text), ['No title'])
  await restoreNote(me, original)
  assert.deepEqual({ ...(await fetchNotes(me))[0], updatedAt: '' }, { ...original, updatedAt: '' })
  stop()
})

test('nobody else can see or touch what’s yours', async () => {
  const me = newPerson()
  const id = await add(me, { title: 'Private', date: '2026-12-24' })
  await addCalendar(me, 'Secret plans').saved
  const [main, secret] = await fetchCalendars(me)
  const noteId = newNoteId(me)
  await addNote(me, noteId, { title: 'Diary' })
  const note = (await fetchNote(me, noteId))!

  const signedOut = emulator.unauthenticatedContext().firestore() as unknown as Firestore
  for (const db of [newPerson().db, signedOut]) {
    const intruder: Store = { db, userId: me.userId }
    await assertFails(fetchTasks(intruder, 'all'))
    await assertFails(fetchTask(intruder, id))
    await assertFails(addTask(intruder, { title: 'Planted' }).saved)
    await assertFails(updateTask(intruder, id, { title: 'Changed' }))
    await assertFails(deleteTask(intruder, id))

    await assertFails(fetchCalendars(intruder))
    await assertFails(addCalendar(intruder, 'Planted').saved)
    await assertFails(renameCalendar(intruder, main!, 'Changed'))
    await assertFails(renameCalendar(intruder, secret!, 'Changed'))
    await assertFails(deleteCalendar(intruder, secret!, []))

    await assertFails(fetchNotes(intruder))
    await assertFails(fetchNote(intruder, noteId))
    await assertFails(addNote(intruder, newNoteId(intruder), { title: 'Planted' }))
    await assertFails(updateNote(intruder, noteId, { text: 'Changed' }))
    await assertFails(deleteNote(intruder, noteId))
  }
  assert.equal((await fetchTask(me, id))?.title, 'Private')
  assert.deepEqual(await fetchCalendars(me), [main, secret])
  assert.deepEqual(await fetchNotes(me), [note])
})

test('tasks that would break the calendar are refused', async () => {
  const me = newPerson()
  const id = await add(me, { title: 'Fine' })
  const broken: Record<string, unknown>[] = [
    { title: '' },
    { title: 'x'.repeat(501) },
    { date: 'tomorrow' },
    { date: '2026-12-24T10:00' },
    { color: 'green' },
    { done: 'yes' },
    { subtasks: 'none' },
    { calendar: null },
    { calendar: '' },
    { calendar: 'x'.repeat(101) },
    { extra: true },
  ]
  for (const changes of broken) {
    await assertFails(updateTask(me, id, changes as Partial<Task>))
  }
})

test('calendars and notes that would break the app are refused', async () => {
  const me = newPerson()
  const store = (kind: string, fields: object) =>
    setDoc(doc(me.db, 'users', me.userId, kind, 'one'), { createdAt: serverTimestamp(), ...fields })

  await store('calendars', { name: 'x'.repeat(100) })
  for (const fields of [{}, { name: '' }, { name: 'x'.repeat(101) }, { name: 7 }, { name: 'Fine', extra: true }]) {
    await assertFails(store('calendars', fields))
  }
  await assertFails(setDoc(doc(me.db, 'users', me.userId, 'calendars', 'two'), { name: 'Fine', createdAt: 'today' }))

  const note = { title: '', text: '', updatedAt: serverTimestamp() }
  await store('notes', { ...note, title: 'x'.repeat(500), text: 'x'.repeat(100_000) })
  for (const fields of [{ title: 'x'.repeat(501) }, { text: 'x'.repeat(100_001) }, { text: null }, { extra: true }]) {
    await assertFails(store('notes', { ...note, ...fields }))
  }
})

test('nothing can be stored outside your own tasks, calendars and notes', async () => {
  const me = newPerson()
  await assertFails(setDoc(doc(me.db, 'users', me.userId), { admin: true }))
  await assertFails(setDoc(doc(me.db, 'users', me.userId, 'anything', 'else'), { hello: 'world' }))
  await assertFails(setDoc(doc(me.db, 'anything', 'else'), { hello: 'world' }))
})
