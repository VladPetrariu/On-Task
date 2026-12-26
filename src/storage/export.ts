// Turns what you have in On Task into a file you can keep or open somewhere else.

import { calendarOf, fetchCalendars, type Calendar } from './calendars.ts'
import { fetchNotes, type Note } from './notes.ts'
import { fetchTasks, type Store, type Task } from './tasks.ts'

export interface Everything {
  calendars: Calendar[]
  tasks: Task[]
  notes: Note[]
}

/** Loads it straight from the server. Fails when offline. */
export async function fetchEverything(store: Store): Promise<Everything> {
  const [calendars, tasks, notes] = await Promise.all([
    fetchCalendars(store),
    fetchTasks(store, 'all'),
    fetchNotes(store),
  ])
  return { calendars, tasks, notes }
}

/** Everything, exactly as stored. Best as a backup. */
export function toJson(everything: Everything): string {
  return JSON.stringify({ app: 'On Task', exportedAt: new Date().toISOString(), ...everything }, null, 2)
}

/** A table of your tasks for Excel, Numbers, Google Sheets or Notion. */
export function toCsv({ tasks, calendars }: Everything): string {
  const rows = tasks.map((task) => [
    task.title,
    task.date ?? '',
    calendarOf(task, calendars).name,
    task.color ?? '',
    task.done ? 'yes' : 'no',
    task.subtasks.map((subtask) => `[${subtask.done ? 'x' : ' '}] ${subtask.title}`).join('\n'),
    task.notes,
  ])
  const table = [['Task', 'Day', 'Calendar', 'Colour', 'Done', 'Subtasks', 'Notes'], ...rows]
  // Excel needs this invisible first character to read accents and emoji correctly.
  return '\uFEFF' + table.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

function csvCell(text: string): string {
  // Spreadsheets run anything starting with these as a formula, so notes like
  // "- buy milk" would show up as an error. A leading apostrophe keeps them as text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
