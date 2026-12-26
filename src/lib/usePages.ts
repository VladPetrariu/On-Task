import { useEffect, useMemo, useState } from 'react'
import type { Notice } from '../components/NoticeArea.tsx'
import {
  addCalendar,
  deleteCalendar,
  fetchTasksIn,
  renameCalendar,
  restoreCalendar,
  watchCalendars,
  type Calendar,
} from '../storage/calendars.ts'
import { errorCode } from '../storage/firebase.ts'
import { deleteNote, newNoteId, restoreNote, watchNotes, type Note } from '../storage/notes.ts'
import { MAIN_CALENDAR, type Store } from '../storage/tasks.ts'
import { useKept } from './updates.ts'

const LAST_CALENDAR = 'on-task:calendar'

interface Options {
  store: Store
  /** Tells you if a change couldn't be saved. */
  save: (saved: Promise<void>) => void
  onNotice: (notice: Notice) => void
  onError: (error: Error) => void
}

export type Pages = ReturnType<typeof usePages>

/** Your calendars and notes, which one of them you're on, and what the sidebar can do with them. */
export function usePages({ store, save, onNotice, onError }: Options) {
  // Both are undefined while loading.
  const [calendars, showCalendar] = useStored(watchCalendars, store, onError)
  const [notes, showNote] = useStored(watchNotes, store, onError)

  // With a note open, this is the calendar you go back to.
  const [chosen, setChosen] = useKept('calendar', () => localStorage.getItem(LAST_CALENDAR) ?? MAIN_CALENDAR)
  const [noteId, setNoteId] = useKept<string | null>('note', () => null)
  // Made here, so there's no need to wait and see what's in it.
  const [newNote, setNewNote] = useState<string | null>(null)

  // The calendar you chose may have been deleted on another device.
  const calendar = calendars && (calendars.find(({ id }) => id === chosen) ?? calendars[0]!)
  const note = notes?.find(({ id }) => id === noteId)

  function openCalendar(id: string) {
    localStorage.setItem(LAST_CALENDAR, id)
    setChosen(id)
    setNoteId(null)
  }

  /** Goes back to the calendar and offers to undo it. */
  function leaveDeleted(note: Note, text: string) {
    setNoteId(null)
    const undo = () => {
      save(restoreNote(store, note))
      showNote(note)
      setNoteId(note.id)
    }
    onNotice({ text, action: { label: 'Undo', run: undo } })
  }

  return {
    calendars,
    calendar,
    calendarId: calendar?.id ?? chosen,
    openCalendar,

    newCalendar(name: string): string {
      const { id, saved } = addCalendar(store, name)
      save(saved)
      showCalendar({ id, name, createdAt: new Date().toISOString() })
      return id
    },

    rename: (calendar: Calendar, name: string) => save(renameCalendar(store, calendar, name)),

    /** Asks first if there are tasks in it, which go too. Says whether it was deleted. */
    async remove(calendar: Calendar): Promise<boolean> {
      const offline = { text: 'You’re offline. Connect to delete a calendar.' }
      if (!navigator.onLine) {
        onNotice(offline) // finding that out by trying can take a while
        return false
      }
      try {
        const tasks = await fetchTasksIn(store, calendar)
        const its = tasks.length === 1 ? 'the task in it' : `the ${tasks.length} tasks in it`
        if (tasks.length > 0 && !confirm(`Delete “${calendar.name}” and ${its}?`)) return false
        save(deleteCalendar(store, calendar, tasks))
        onNotice({
          text: `Deleted “${calendar.name}”`,
          action: { label: 'Undo', run: () => save(restoreCalendar(store, calendar, tasks)) },
        })
        return true
      } catch (error) {
        console.error(error)
        onNotice(errorCode(error) === 'unavailable' ? offline : { text: 'That didn’t work. Try again.' })
        return false
      }
    },

    notes,
    /** The note you're on, or null when you're on a calendar. */
    noteId,
    /** The same note as it's stored, if it is. */
    note,
    /** Whether we know what's in it, so you can write in it. */
    isNoteReady: notes !== undefined || noteId === newNote,
    openNote: setNoteId,

    startNote() {
      const id = newNoteId(store)
      setNewNote(id)
      setNoteId(id)
    },

    removeNote(note: Note) {
      save(deleteNote(store, note.id))
      leaveDeleted(note, `Deleted “${nameOf(note)}”`)
    },

    /** For when the note you're on was deleted on another device. */
    noteIsGone: (note: Note) => leaveDeleted(note, `“${nameOf(note)}” was deleted on another device`),
  }
}

type Watch<Item> = (store: Store, onItems: (items: Item[]) => void, onError: (error: Error) => void) => () => void

/**
 * Everything of one kind, kept up to date. What you add takes a moment to be reported
 * back, so there's also a way to show it straight away.
 */
function useStored<Item extends { id: string }>(watch: Watch<Item>, store: Store, onError: (error: Error) => void) {
  const [stored, setStored] = useState<Item[]>()
  const [added, setAdded] = useState<Item | null>(null)
  useEffect(() => watch(store, setStored, onError), [watch, store, onError])

  const isWaiting = stored !== undefined && added !== null && !stored.some(({ id }) => id === added.id)
  useEffect(() => {
    if (stored && !isWaiting) setAdded(null)
  })

  const items = useMemo(() => (isWaiting ? [...stored, added] : stored), [isWaiting, stored, added])
  return [items, setAdded] as const
}

/** What to call a note. */
export function nameOf(note: Pick<Note, 'title'>): string {
  return note.title.trim() || 'Untitled'
}
