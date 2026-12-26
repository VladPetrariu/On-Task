import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Calendar } from '../src/storage/calendars.ts'
import { toCsv, toJson } from '../src/storage/export.ts'
import type { Note } from '../src/storage/notes.ts'
import type { Task } from '../src/storage/tasks.ts'

const calendars: Calendar[] = [
  { id: 'main', name: 'My calendar', createdAt: '' },
  { id: 'c1', name: 'School', createdAt: '2026-11-01T10:00:00.000Z' },
]

const task: Task = {
  id: 'a1',
  calendar: 'c1',
  title: 'Plan trip, "maybe"',
  date: '2026-12-24',
  color: 'orange',
  done: false,
  notes: '- book train\n- pack 🎒',
  subtasks: [
    { id: 's1', title: 'Tickets', done: true },
    { id: 's2', title: 'Hotel', done: false },
  ],
  order: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
}

const note: Note = {
  id: 'n1',
  title: 'Films to see',
  text: '- "Up"\n- Amélie 🎬',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
}

const csvOf = (...tasks: Task[]) => toCsv({ calendars, tasks, notes: [note] })

test('the backup file holds everything unchanged', () => {
  const { exportedAt, ...rest } = JSON.parse(toJson({ calendars, tasks: [task], notes: [note] }))
  assert.deepEqual(rest, { app: 'On Task', calendars, tasks: [task], notes: [note] })
  assert.ok(Date.parse(exportedAt))
})

test('the spreadsheet file keeps commas, quotes, line breaks and emoji intact', () => {
  const csv = csvOf(task)
  assert.ok(csv.startsWith('\uFEFFTask,Day,Calendar,Colour,Done,Subtasks,Notes\r\n'))
  assert.ok(csv.includes('"Plan trip, ""maybe""",2026-12-24,School,orange,no,"[x] Tickets\n[ ] Hotel"'))
  assert.ok(csv.includes('pack 🎒'))
})

test('text that looks like a formula is kept as text', () => {
  const csv = csvOf({ ...task, title: '=1+1', notes: '- milk' })
  assert.ok(csv.includes("'=1+1") && csv.includes("'- milk"))
})

test('a task without a day, colour or notes leaves those cells empty', () => {
  const csv = csvOf({ ...task, title: 'Read', date: null, color: null, notes: '', subtasks: [], done: true })
  assert.equal(csv.split('\r\n')[1], 'Read,,School,,yes,,')
})

test('a task whose calendar is gone counts as being in the main one', () => {
  assert.match(csvOf({ ...task, calendar: 'deleted' }), /2026-12-24,My calendar,orange/)
})
