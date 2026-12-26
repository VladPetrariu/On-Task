// Your calendars. Each one has its own tasks and its own Anytime list.

import {
  collection,
  doc,
  getDocsFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type QuerySnapshot,
  type WriteBatch,
} from 'firebase/firestore'
import { fetchTasks, MAIN_CALENDAR, tasksOf, toStored, type Store, type Task } from './tasks.ts'

export interface Calendar {
  id: string
  name: string
  createdAt: string
}

// The same limit is enforced by firestore.rules.
export const MAX_CALENDAR_NAME = 100

/**
 * Everyone has the main calendar, and it always comes first. It isn't stored until you
 * rename it, and it can't be deleted.
 */
const MAIN: Calendar = { id: MAIN_CALENDAR, name: 'My calendar', createdAt: '' }

/** Calls onCalendars now and after every change, the main one first and then the oldest. */
export function watchCalendars(
  store: Store,
  onCalendars: (calendars: Calendar[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(calendarsOf(store), (found) => onCalendars(toCalendars(found)), onError)
}

/** Loads them once, straight from the server. Fails when offline. */
export async function fetchCalendars(store: Store): Promise<Calendar[]> {
  return toCalendars(await getDocsFromServer(calendarsOf(store)))
}

/**
 * The calendar a task shows up in. If its own was deleted on another device in the
 * meantime, that's the main one, so a task can never go missing.
 */
export function calendarOf(task: Task, calendars: Calendar[]): Calendar {
  return calendars.find(({ id }) => id === task.calendar) ?? calendars[0]!
}

// As in tasks.ts, these promises finish once the server has the change.

export function addCalendar(store: Store, name: string): { id: string; saved: Promise<void> } {
  const ref = doc(calendarsOf(store))
  // This device's own time. The server's isn't known until later, and then the list would change order.
  return { id: ref.id, saved: setDoc(ref, { name, createdAt: Timestamp.now() }) }
}

export function renameCalendar(store: Store, calendar: Calendar, name: string): Promise<void> {
  return setDoc(doc(calendarsOf(store), calendar.id), { name, createdAt: toTime(calendar.createdAt) })
}

/** Finds everything that would be deleted with a calendar. Fails when offline. */
export function fetchTasksIn(store: Store, calendar: Calendar): Promise<Task[]> {
  return fetchTasks(store, { calendar: calendar.id })
}

/** Deletes a calendar and the tasks in it, which come from fetchTasksIn. */
export function deleteCalendar(store: Store, calendar: Calendar, tasks: Task[]): Promise<void> {
  return writeAll(store, [
    ...tasks.map((task) => (batch: WriteBatch) => batch.delete(doc(tasksOf(store), task.id))),
    (batch) => batch.delete(doc(calendarsOf(store), calendar.id)),
  ])
}

/** Puts back a calendar that was just deleted, and its tasks. */
export function restoreCalendar(store: Store, calendar: Calendar, tasks: Task[]): Promise<void> {
  const { id, name, createdAt } = calendar
  return writeAll(store, [
    (batch) => batch.set(doc(calendarsOf(store), id), { name, createdAt: toTime(createdAt) }),
    ...tasks.map((task) => (batch: WriteBatch) => batch.set(doc(tasksOf(store), task.id), toStored(task))),
  ])
}

/** Makes many changes at once. They reach the server in this order, up to 400 at a time. */
async function writeAll(store: Store, changes: ((batch: WriteBatch) => void)[]): Promise<void> {
  const batches: Promise<void>[] = []
  for (let start = 0; start < changes.length; start += 400) {
    const batch = writeBatch(store.db)
    for (const change of changes.slice(start, start + 400)) change(batch)
    batches.push(batch.commit())
  }
  await Promise.all(batches)
}

function calendarsOf(store: Store) {
  return collection(store.db, 'users', store.userId, 'calendars')
}

function toCalendars(found: QuerySnapshot): Calendar[] {
  const stored = found.docs.map((each): Calendar => {
    const data = each.data({ serverTimestamps: 'estimate' })
    return { id: each.id, name: data.name, createdAt: data.createdAt.toDate().toISOString() }
  })
  const main = stored.find(({ id }) => id === MAIN_CALENDAR) ?? MAIN
  const others = stored.filter(({ id }) => id !== MAIN_CALENDAR)
  return [main, ...others.sort((a, b) => a.createdAt.localeCompare(b.createdAt))]
}

function toTime(createdAt: string) {
  return createdAt ? Timestamp.fromDate(new Date(createdAt)) : serverTimestamp()
}
