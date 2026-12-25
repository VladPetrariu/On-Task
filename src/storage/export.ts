// Turns all your tasks into a file you can keep or open somewhere else.

import type { Task } from './tasks.ts'

/** Everything, exactly as stored. Best as a backup. */
export function toJson(tasks: Task[]): string {
  return JSON.stringify({ app: 'On Task', exportedAt: new Date().toISOString(), tasks }, null, 2)
}

/** A table for Excel, Numbers, Google Sheets or Notion. */
export function toCsv(tasks: Task[]): string {
  const rows = tasks.map((task) => [
    task.title,
    task.date ?? '',
    task.color ?? '',
    task.done ? 'yes' : 'no',
    task.subtasks.map((subtask) => `[${subtask.done ? 'x' : ' '}] ${subtask.title}`).join('\n'),
    task.notes,
  ])
  const table = [['Task', 'Day', 'Colour', 'Done', 'Subtasks', 'Notes'], ...rows]
  // Excel needs this invisible first character to read accents and emoji correctly.
  return '\uFEFF' + table.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

function csvCell(text: string): string {
  // Spreadsheets run anything starting with these as a formula, so notes like
  // "- buy milk" would show up as an error. A leading apostrophe keeps them as text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
