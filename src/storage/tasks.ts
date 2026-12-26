// Every read and write of your tasks goes through this file. The app and the
// command-line tool in cli/ both use it, so moving to another service one day
// means replacing what's in this folder, not the whole app.

import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentSnapshot,
  type Firestore,
  type QuerySnapshot,
} from 'firebase/firestore'
import type { Day } from '../lib/dates.ts'

// Each one also needs a shade in src/styles.css and a place in firestore.rules.
export const COLORS = ['red', 'orange', 'yellow', 'blue', 'purple', 'pink'] as const
export type Color = (typeof COLORS)[number]

export interface Subtask {
  id: string
  title: string
  done: boolean
}

/** The calendar everyone starts with. See calendars.ts. */
export const MAIN_CALENDAR = 'main'

export interface Task {
  id: string
  /** The id of the calendar it's in. */
  calendar: string
  title: string
  /** The day it sits on, or null when it's in the Anytime list. */
  date: Day | null
  color: Color | null
  done: boolean
  notes: string
  subtasks: Subtask[]
  /** Position within its day or list, lowest first. */
  order: number
  createdAt: string
  updatedAt: string
}

/** The parts of a task you can change. */
export type TaskFields = Omit<Task, 'id' | 'createdAt' | 'updatedAt'>
export type NewTask = Pick<TaskFields, 'title'> & Partial<TaskFields>

// The same limits are enforced by firestore.rules.
export const MAX_TITLE = 500
export const MAX_NOTES = 50_000
export const MAX_SUBTASKS = 200

/** Which database to use, and whose tasks. */
export interface Store {
  db: Firestore
  userId: string
}

/** Which tasks to load. Except for the last, they come from every calendar. */
export type Which = { from: Day; to: Day } | 'anytime' | 'all' | { calendar: string }

/**
 * Calls onTasks now and again after every change, including changes made on
 * your other devices. Returns a function that stops watching.
 */
export function watchTasks(
  store: Store,
  which: Which,
  onTasks: (tasks: Task[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(find(store, which), (found) => onTasks(toTasks(found)), onError)
}

// Tasks that were just added and may not have reached the server yet.
const arriving = new Map<string, Promise<unknown>>()

function arrive(id: string, saved: Promise<void>): Promise<void> {
  arriving.set(id, saved.catch(() => {}).then(() => arriving.delete(id)))
  return saved
}

/**
 * Like watchTasks, for one task. Gives null once it has been deleted.
 *
 * For a task that was just added, this starts once the server has it, so not while
 * you're offline. If you ask any sooner, the server can answer that there's no such task.
 */
export function watchTask(
  store: Store,
  id: string,
  onTask: (task: Task | null) => void,
  onError: (error: Error) => void,
): () => void {
  let stop: (() => void) | null = null
  let isStopped = false
  const start = () => {
    if (isStopped) return
    stop = onSnapshot(
      doc(tasksOf(store), id),
      (found) => onTask(found.exists() ? toTask(found) : null),
      onError,
    )
  }
  const arrival = arriving.get(id)
  if (arrival) arrival.then(start)
  else start()
  return () => {
    isStopped = true
    stop?.()
  }
}

/**
 * Loads tasks once, straight from the server. Fails when offline instead of
 * quietly returning only what this device happens to remember.
 */
export async function fetchTasks(store: Store, which: Which): Promise<Task[]> {
  return toTasks(await getDocsFromServer(find(store, which)))
}

export async function fetchTask(store: Store, id: string): Promise<Task | null> {
  const found = await getDocFromServer(doc(tasksOf(store), id))
  return found.exists() ? toTask(found) : null
}

// The promises below finish once the server has the change. Offline, that can be
// much later, so the app doesn't wait for them: Firestore shows the change at
// once, keeps it on the device and sends it when it can.

export function addTask(store: Store, task: NewTask): { id: string; saved: Promise<void> } {
  const ref = doc(tasksOf(store))
  const saved = setDoc(ref, {
    calendar: MAIN_CALENDAR,
    date: null,
    color: null,
    done: false,
    notes: '',
    subtasks: [],
    order: Date.now(),
    ...task,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: ref.id, saved: arrive(ref.id, saved) }
}

/** What the screen for a new task starts with. It has no id until it's added. */
export function blankTask(date: Day | null, calendar: string): Task {
  const now = new Date().toISOString()
  return {
    id: '',
    calendar,
    title: '',
    date,
    color: null,
    done: false,
    notes: '',
    subtasks: [],
    order: Date.now(),
    createdAt: now,
    updatedAt: now,
  }
}

export function updateTask(store: Store, id: string, changes: Partial<TaskFields>): Promise<void> {
  return updateDoc(doc(tasksOf(store), id), { ...changes, updatedAt: serverTimestamp() })
}

export function deleteTask(store: Store, id: string): Promise<void> {
  return deleteDoc(doc(tasksOf(store), id))
}

/** Puts back a task that was just deleted. */
export function restoreTask(store: Store, task: Task): Promise<void> {
  return arrive(task.id, setDoc(doc(tasksOf(store), task.id), toStored(task)))
}

/** For calendars.ts, which deletes and restores a calendar together with its tasks. */
export function tasksOf(store: Store) {
  return collection(store.db, 'users', store.userId, 'tasks')
}

/** A task the way it's stored, for putting it back. */
export function toStored({ id: _, createdAt, ...fields }: Task) {
  return { ...fields, createdAt: Timestamp.fromDate(new Date(createdAt)), updatedAt: serverTimestamp() }
}

function find(store: Store, which: Which) {
  const tasks = tasksOf(store)
  if (which === 'all') return query(tasks)
  if (which === 'anytime') return query(tasks, where('date', '==', null))
  if ('calendar' in which) return query(tasks, where('calendar', '==', which.calendar))
  return query(tasks, where('date', '>=', which.from), where('date', '<=', which.to))
}

function toTasks(found: QuerySnapshot): Task[] {
  return found.docs.map(toTask).sort(byDayThenOrder)
}

function toTask(found: DocumentSnapshot): Task {
  // A change made a moment ago has no server time yet, so use this device's clock.
  const data = found.data({ serverTimestamps: 'estimate' })!
  return {
    id: found.id,
    calendar: data.calendar ?? MAIN_CALENDAR, // tasks from before there were calendars don't say
    title: data.title,
    date: data.date,
    color: data.color,
    done: data.done,
    notes: data.notes,
    subtasks: data.subtasks,
    order: data.order,
    createdAt: data.createdAt.toDate().toISOString(),
    updatedAt: data.updatedAt.toDate().toISOString(),
  }
}

/** Earliest day first, then by position. Tasks without a day come last. */
function byDayThenOrder(a: Task, b: Task): number {
  return (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.order - b.order
}
