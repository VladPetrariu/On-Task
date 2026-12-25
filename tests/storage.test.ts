// Runs against the local Firebase emulator, with the real privacy rules loaded.

import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, setLogLevel, type Firestore } from 'firebase/firestore'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import {
  addTask,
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
/** A fresh account with no tasks. */
function newPerson(): Store {
  const userId = `storage-test-${process.pid}-${people++}`
  return { userId, db: emulator.authenticatedContext(userId).firestore() as unknown as Firestore }
}

async function add(store: Store, task: NewTask): Promise<string> {
  const { id, saved } = addTask(store, task)
  await saved
  return id
}

before(() => assert.ok(emulator))
after(() => emulator.cleanup())

test('a new task starts with sensible defaults', async () => {
  const me = newPerson()
  const id = await add(me, { title: 'Water plants', date: '2026-12-24' })
  const { createdAt, updatedAt, order, ...rest } = (await fetchTask(me, id))!
  assert.deepEqual(rest, {
    id,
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
  assert.deepEqual(titles(), ['Dentist', 'Laundry'])

  await updateTask(me, dentist, { date: '2027-01-10' })
  assert.deepEqual(titles(), ['Laundry'])

  await deleteTask(me, laundry)
  assert.deepEqual(titles(), [])
  stop()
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

test('nobody else can see or touch your tasks', async () => {
  const me = newPerson()
  const id = await add(me, { title: 'Private', date: '2026-12-24' })

  const signedOut = emulator.unauthenticatedContext().firestore() as unknown as Firestore
  for (const db of [newPerson().db, signedOut]) {
    const intruder: Store = { db, userId: me.userId }
    await assertFails(fetchTasks(intruder, 'all'))
    await assertFails(fetchTask(intruder, id))
    await assertFails(addTask(intruder, { title: 'Planted' }).saved)
    await assertFails(updateTask(intruder, id, { title: 'Changed' }))
    await assertFails(deleteTask(intruder, id))
  }
  assert.equal((await fetchTask(me, id))?.title, 'Private')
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
    { extra: true },
  ]
  for (const changes of broken) {
    await assertFails(updateTask(me, id, changes as Partial<Task>))
  }
})

test('nothing can be stored outside your own task list', async () => {
  const me = newPerson()
  await assertFails(setDoc(doc(me.db, 'users', me.userId), { admin: true }))
  await assertFails(setDoc(doc(me.db, 'anything', 'else'), { hello: 'world' }))
})
