// Your general notes: pages of writing that don't belong to a task.

import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore'
import type { Store } from './tasks.ts'

export interface Note {
  id: string
  /** May be empty. */
  title: string
  text: string
  createdAt: string
  updatedAt: string
}

/** The parts of a note you can change. */
export type NoteFields = Pick<Note, 'title' | 'text'>

// The same limits are enforced by firestore.rules.
export const MAX_NOTE_TITLE = 500
export const MAX_NOTE_TEXT = 100_000

/** Calls onNotes now and after every change, the oldest note first. */
export function watchNotes(
  store: Store,
  onNotes: (notes: Note[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(notesOf(store), (found) => onNotes(toNotes(found)), onError)
}

/** Loads them once, straight from the server. Fails when offline. */
export async function fetchNotes(store: Store): Promise<Note[]> {
  return toNotes(await getDocsFromServer(notesOf(store)))
}

export async function fetchNote(store: Store, id: string): Promise<Note | null> {
  const found = await getDocFromServer(doc(notesOf(store), id))
  return found.exists() ? toNote(found) : null
}

/** An id for a note that isn't stored yet. */
export function newNoteId(store: Store): string {
  return doc(notesOf(store)).id
}

// As in tasks.ts, these promises finish once the server has the change.

export function addNote(store: Store, id: string, fields: Partial<NoteFields>): Promise<void> {
  return setDoc(doc(notesOf(store), id), {
    title: '',
    text: '',
    ...fields,
    createdAt: Timestamp.now(), // see addCalendar
    updatedAt: serverTimestamp(),
  })
}

export function updateNote(store: Store, id: string, changes: Partial<NoteFields>): Promise<void> {
  return updateDoc(doc(notesOf(store), id), { ...changes, updatedAt: serverTimestamp() })
}

export function deleteNote(store: Store, id: string): Promise<void> {
  return deleteDoc(doc(notesOf(store), id))
}

/** Puts back a note that was just deleted. */
export function restoreNote(store: Store, { id, title, text, createdAt }: Note): Promise<void> {
  return setDoc(doc(notesOf(store), id), {
    title,
    text,
    createdAt: Timestamp.fromDate(new Date(createdAt)),
    updatedAt: serverTimestamp(),
  })
}

function notesOf(store: Store) {
  return collection(store.db, 'users', store.userId, 'notes')
}

function toNotes(found: QuerySnapshot): Note[] {
  return found.docs.map(toNote).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function toNote(found: DocumentSnapshot): Note {
  const data = found.data({ serverTimestamps: 'estimate' })!
  return {
    id: found.id,
    title: data.title,
    text: data.text,
    createdAt: data.createdAt.toDate().toISOString(),
    updatedAt: data.updatedAt.toDate().toISOString(),
  }
}
