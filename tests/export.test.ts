import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toCsv, toJson } from '../src/storage/export.ts'
import type { Task } from '../src/storage/tasks.ts'

const task: Task = {
  id: 'a1',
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

test('the backup file holds every task unchanged', () => {
  assert.deepEqual(JSON.parse(toJson([task])).tasks, [task])
})

test('the spreadsheet file keeps commas, quotes, line breaks and emoji intact', () => {
  const csv = toCsv([task])
  assert.ok(csv.startsWith('\uFEFFTask,Day,Colour,Done,Subtasks,Notes\r\n'))
  assert.ok(csv.includes('"Plan trip, ""maybe""",2026-12-24,orange,no,"[x] Tickets\n[ ] Hotel"'))
  assert.ok(csv.includes('pack 🎒'))
})

test('text that looks like a formula is kept as text', () => {
  const csv = toCsv([{ ...task, title: '=1+1', notes: '- milk' }])
  assert.ok(csv.includes("'=1+1") && csv.includes("'- milk"))
})

test('a task without a day, colour or notes leaves those cells empty', () => {
  const csv = toCsv([{ ...task, title: 'Read', date: null, color: null, notes: '', subtasks: [], done: true }])
  assert.equal(csv.split('\r\n')[1], 'Read,,,yes,,')
})
