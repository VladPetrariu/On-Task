import { CalendarDays, ChevronLeft, ChevronRight, ListTodo, PanelRight, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActionsContext, type Actions } from '../lib/actions.ts'
import { addMonths, getToday, monthName, monthOf, type Day } from '../lib/dates.ts'
import { DragArea } from '../lib/drag.tsx'
import { useMediaQuery, useOnline, useToday } from '../lib/hooks.ts'
import { useKept } from '../lib/updates.ts'
import { nameOf, usePages } from '../lib/usePages.ts'
import { useTasks } from '../lib/useTasks.ts'
import { db, type User } from '../storage/firebase.ts'
import type { Note } from '../storage/notes.ts'
import { addTask, blankTask, deleteTask, restoreTask, updateTask, type Store, type Task } from '../storage/tasks.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { AnytimeList } from './AnytimeList.tsx'
import type { Scroller } from './MonthScroller.tsx'
import { MonthView } from './MonthView.tsx'
import { NotePage, type NoteHandle } from './NotePage.tsx'
import { NoticeArea, type Notice } from './NoticeArea.tsx'
import { PhoneMonth } from './PhoneMonth.tsx'
import { Sidebar } from './Sidebar.tsx'
import { TaskDetail } from './TaskDetail.tsx'

const SIDE_LIST = 'on-task:side-list'

/** The whole app once you're signed in. */
export function Planner({ user }: { user: User }) {
  const store = useMemo<Store>(() => ({ db, userId: user.uid }), [user.uid])
  const today = useToday()
  const online = useOnline()
  const isPhone = useMediaQuery('(max-width: 759px)')

  const calendar = useRef<Scroller>(null)
  const [month, setMonth] = useKept('month', () => monthOf(getToday()))
  const [selectedDay, setSelectedDay] = useKept('day', getToday) // phone only
  const [tab, setTab] = useKept<'calendar' | 'anytime'>('tab', () => 'calendar') // phone only
  const [sideListOpen, setSideListOpen] = useState(startsWithSideList)
  const [openTask, setOpenTask] = useState<Task | null>(null)
  const justAdded = useRef<string>(undefined)
  const closeTask = useCallback((added?: string) => {
    justAdded.current = added
    setOpenTask(null)
  }, [])
  const [notice, setNotice] = useState<Notice | null>(null)

  const loadingFailed = useCallback((error: Error) => {
    console.error(error)
    setNotice({ text: 'Couldn’t load everything. Reload to try again.' })
  }, [])
  const save = useCallback((saved: Promise<void>) => {
    saved.catch((error) => {
      console.error(error)
      setNotice({ text: 'That change couldn’t be saved.' })
    })
  }, [])

  const pages = usePages({ store, save, onNotice: setNotice, onError: loadingFailed })
  const { calendars = [], calendarId, noteId } = pages
  const note = useRef<NoteHandle>(null)
  const sidebarButton = useRef<HTMLButtonElement>(null)
  const { byDay, anytime } = useTasks(store, month, pages, loadingFailed)

  // A task you just added goes at the end of its list, which can be off the screen.
  useEffect(() => {
    const card = justAdded.current && document.querySelector(`.card[data-id="${justAdded.current}"]`)
    if (!card) return // nothing was added, or it's still on its way here
    card.scrollIntoView({ block: 'nearest' })
    justAdded.current = undefined
  }, [openTask, byDay, anytime])

  const actions = useMemo<Actions>(() => {
    return {
      // New tasks go into the calendar you're looking at.
      add(task) {
        const { id, saved } = addTask(store, { calendar: calendarId, ...task })
        save(saved)
        return id
      },
      change: (id, changes) => save(updateTask(store, id, changes)),
      open: setOpenTask,
      start: (day) => setOpenTask(blankTask(day, calendarId)),
      remove(task) {
        setOpenTask(null)
        save(deleteTask(store, task.id))
        setNotice({
          text: `Deleted “${task.title}”`,
          action: { label: 'Undo', run: () => save(restoreTask(store, task)) },
        })
      },
    }
  }, [store, save, calendarId])

  function showDay(day: Day) {
    setSelectedDay(day)
    calendar.current!.show(monthOf(day))
  }

  // Once you've scrolled to another month, choose a day in it: today, or else the 1st.
  useEffect(() => {
    const choose = (day: Day) => (monthOf(day) === month ? day : monthOf(today) === month ? today : `${month}-01`)
    const timer = setTimeout(() => setSelectedDay(choose), 150)
    return () => clearTimeout(timer)
  }, [month, today])

  function toggleSideList() {
    setSideListOpen(!sideListOpen)
    localStorage.setItem(SIDE_LIST, sideListOpen ? 'closed' : 'open')
  }

  function showTab(tab: 'calendar' | 'anytime') {
    setTab(tab)
    pages.openCalendar(calendarId)
  }

  /** The focus was in the note, so it needs somewhere else to go. */
  function leaveNote(leave: (note: Note) => void, note: Note) {
    leave(note)
    sidebarButton.current!.focus()
  }

  const showsMonth = !noteId && (!isPhone || tab === 'calendar')
  const hidesYear = isPhone && month.slice(0, 4) === today.slice(0, 4) // saves space

  const account = <AccountMenu user={user} store={store} onNotice={setNotice} />

  return (
    <ActionsContext value={actions}>
      <DragArea className="planner">
        <Sidebar pages={pages} button={sidebarButton} account={isPhone && account} notice={notice} />
        <header className="bar">
          <h1 className="bar-title">
            {!noteId && calendars.length > 1 && <span className="bar-calendar">{pages.calendar!.name}</span>}
            {noteId ? (
              <span className="visually-hidden">{pages.note ? nameOf(pages.note) : 'New note'}</span>
            ) : showsMonth ? (
              <>
                <b>{monthName(month)}</b> {hidesYear ? '' : month.slice(0, 4)}
              </>
            ) : (
              <b>Anytime</b>
            )}
          </h1>
          {showsMonth && (
            <nav className="bar-nav" aria-label="Month">
              <button type="button" className="icon-button" aria-label="Previous month" onClick={() => calendar.current!.show(addMonths(month, -1))}>
                <ChevronLeft size={18} />
              </button>
              <button type="button" className="plain-button" onClick={() => showDay(today)}>
                Today
              </button>
              <button type="button" className="icon-button" aria-label="Next month" onClick={() => calendar.current!.show(addMonths(month, 1))}>
                <ChevronRight size={18} />
              </button>
            </nav>
          )}
          {!isPhone && !noteId && (
            <button
              type="button"
              className="icon-button"
              aria-label="Anytime list"
              title={sideListOpen ? 'Hide the Anytime list' : 'Show the Anytime list'}
              aria-pressed={sideListOpen}
              onClick={toggleSideList}
            >
              <PanelRight size={18} />
            </button>
          )}
          {!noteId && !showsMonth && (
            <button
              type="button"
              className="icon-button"
              aria-label="Add a task without a day"
              onClick={() => actions.start(null)}
            >
              <Plus size={22} />
            </button>
          )}
          {pages.note && (
            <button
              type="button"
              className="icon-button"
              aria-label="Delete note"
              title="Delete note"
              onClick={() => note.current!.remove()}
            >
              <Trash2 size={17} />
            </button>
          )}
          {!isPhone && account}
        </header>

        {!online && (
          <p className="offline" role="status">
            You’re offline. Changes are kept on this device and sync when you’re back.
          </p>
        )}

        {noteId ? (
          pages.isNoteReady && (
            <NotePage
              key={noteId}
              ref={note}
              store={store}
              id={noteId}
              note={pages.note}
              save={save}
              onRemove={(note) => leaveNote(pages.removeNote, note)}
              onGone={(note) => leaveNote(pages.noteIsGone, note)}
            />
          )
        ) : isPhone ? (
          // Starting afresh for each list opens it at the top.
          <main key={`${tab} ${calendarId}`} className="phone">
            {tab === 'calendar' ? (
              <PhoneMonth
                ref={calendar}
                month={month}
                onMonth={setMonth}
                today={today}
                selected={selectedDay}
                onSelect={showDay}
                byDay={byDay}
              />
            ) : (
              <AnytimeList tasks={anytime} />
            )}
          </main>
        ) : (
          <main className="workspace">
            <MonthView ref={calendar} month={month} onMonth={setMonth} today={today} byDay={byDay} />
            {/* Afresh for each calendar, so anything you were typing is added to the one you typed it in. */}
            {sideListOpen && <AnytimeList key={calendarId} tasks={anytime} />}
          </main>
        )}

        {isPhone && (
          <nav className="tabs" aria-label="Sections">
            <button type="button" aria-current={showsMonth ? 'page' : undefined} onClick={() => showTab('calendar')}>
              <CalendarDays size={21} />
              Calendar
            </button>
            <button type="button" aria-current={!noteId && !showsMonth ? 'page' : undefined} onClick={() => showTab('anytime')}>
              <ListTodo size={21} />
              Anytime
            </button>
          </nav>
        )}

        {openTask && <TaskDetail key={openTask.id} store={store} calendars={calendars} opened={openTask} onClose={closeTask} />}
        <NoticeArea notice={notice} onDone={() => setNotice(null)} />
      </DragArea>
    </ActionsContext>
  )
}

/** Open the way you left it, or by default when there's room for it. */
function startsWithSideList(): boolean {
  const saved = localStorage.getItem(SIDE_LIST)
  return saved ? saved === 'open' : innerWidth >= 1040
}
