import { CalendarDays, ChevronLeft, ChevronRight, ListTodo, PanelRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActionsContext, type Actions } from '../lib/actions.ts'
import { addMonths, getToday, monthName, monthOf, type Day } from '../lib/dates.ts'
import { DragArea } from '../lib/drag.tsx'
import { useMediaQuery, useOnline, useToday } from '../lib/hooks.ts'
import { useKept } from '../lib/updates.ts'
import { useTasks } from '../lib/useTasks.ts'
import { db, type User } from '../storage/firebase.ts'
import { addTask, deleteTask, restoreTask, updateTask, type Store, type Task } from '../storage/tasks.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { AnytimeList } from './AnytimeList.tsx'
import type { Scroller } from './MonthScroller.tsx'
import { MonthView } from './MonthView.tsx'
import { NoticeArea, type Notice } from './NoticeArea.tsx'
import { PhoneMonth } from './PhoneMonth.tsx'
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
  const closeTask = useCallback(() => setOpenTask(null), [])
  const [notice, setNotice] = useState<Notice | null>(null)

  const loadingFailed = useCallback((error: Error) => {
    console.error(error)
    setNotice({ text: 'Couldn’t load your tasks. Reload to try again.' })
  }, [])
  const { byDay, anytime } = useTasks(store, month, loadingFailed)

  const actions = useMemo<Actions>(() => {
    const save = (saved: Promise<void>) =>
      saved.catch((error) => {
        console.error(error)
        setNotice({ text: 'That change couldn’t be saved.' })
      })
    return {
      add: (task) => save(addTask(store, task).saved),
      change: (id, changes) => save(updateTask(store, id, changes)),
      open: setOpenTask,
      remove(task) {
        setOpenTask(null)
        save(deleteTask(store, task.id))
        setNotice({
          text: `Deleted “${task.title}”`,
          action: { label: 'Undo', run: () => save(restoreTask(store, task)) },
        })
      },
    }
  }, [store])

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

  const showsMonth = !isPhone || tab === 'calendar'
  const hidesYear = isPhone && month.slice(0, 4) === today.slice(0, 4) // saves space

  return (
    <ActionsContext value={actions}>
      <DragArea className="planner">
        <header className="bar">
          <h1 className="bar-title">
            {showsMonth ? (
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
          {!isPhone && (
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
          <AccountMenu user={user} store={store} onNotice={setNotice} />
        </header>

        {!online && (
          <p className="offline" role="status">
            You’re offline. Changes are kept on this device and sync when you’re back.
          </p>
        )}

        {isPhone ? (
          <main className="phone">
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
            {sideListOpen && <AnytimeList tasks={anytime} />}
          </main>
        )}

        {isPhone && (
          <nav className="tabs" aria-label="Sections">
            <button type="button" aria-current={tab === 'calendar' ? 'page' : undefined} onClick={() => setTab('calendar')}>
              <CalendarDays size={21} />
              Calendar
            </button>
            <button type="button" aria-current={tab === 'anytime' ? 'page' : undefined} onClick={() => setTab('anytime')}>
              <ListTodo size={21} />
              Anytime
            </button>
          </nav>
        )}

        {openTask && <TaskDetail key={openTask.id} store={store} opened={openTask} onClose={closeTask} />}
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
