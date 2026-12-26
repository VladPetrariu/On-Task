import { CalendarDays, Ellipsis, FileText, PanelLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type ToggleEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { useMediaQuery } from '../lib/hooks.ts'
import { nameOf, type Pages } from '../lib/usePages.ts'
import { MAX_CALENDAR_NAME, type Calendar } from '../storage/calendars.ts'
import { MAIN_CALENDAR } from '../storage/tasks.ts'
import type { Notice } from './NoticeArea.tsx'

const SIDEBAR = 'on-task:sidebar'

interface Props {
  pages: Pages
  /** The button that shows and hides it. Planner moves the focus there when what had it goes away. */
  button: RefObject<HTMLButtonElement | null>
  /** The account button, when the top bar has no room for it. */
  account: ReactNode
  notice: Notice | null
}

/** Your calendars and notes. They're next to the page, or slide over it if there's no room. */
export function Sidebar({ pages, button, account, notice }: Props) {
  // From this width, a word like “appointment” still fits on a day with the Anytime list open too.
  const hasRoom = useMediaQuery('(min-width: 1380px)')
  const [isOpen, setIsOpen] = useState(() => localStorage.getItem(SIDEBAR) !== 'closed') // where there's room
  const drawer = useRef<HTMLDialogElement>(null) // where there isn't

  function toggle() {
    if (hasRoom) {
      setIsOpen(!isOpen)
      localStorage.setItem(SIDEBAR, isOpen ? 'closed' : 'open')
    } else {
      drawer.current!.showModal()
      drawer.current!.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    }
  }

  function closeDrawer() {
    drawer.current?.close()
  }

  // Messages are at the bottom of the page and can have a button, so don't cover them.
  useEffect(() => {
    if (notice) closeDrawer()
  }, [notice])

  async function remove(calendar: Calendar) {
    if (await pages.remove(calendar)) button.current!.focus()
  }

  const contents = (
    <>
      <PageList pages={pages} beforeOpening={closeDrawer} onRemove={remove} />
      {account}
    </>
  )

  return (
    <>
      <ToggleButton ref={button} isOpen={hasRoom && isOpen} onClick={toggle} />
      {hasRoom && isOpen && <div className="sidebar">{contents}</div>}
      {!hasRoom && (
        <dialog
          ref={drawer}
          className="drawer"
          aria-label="Sidebar"
          onMouseDown={(event) => {
            // The dialog itself is only hit when you press beside it.
            if (event.target !== event.currentTarget) return
            event.preventDefault() // lets the button have the focus back
            closeDrawer()
          }}
        >
          <div className="sidebar">
            <ToggleButton isOpen onClick={closeDrawer} />
            {contents}
          </div>
        </dialog>
      )}
    </>
  )
}

function ToggleButton({ isOpen, ...props }: { isOpen: boolean } & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className="icon-button sidebar-button"
      aria-label="Sidebar"
      title={isOpen ? 'Hide the sidebar' : 'Show the sidebar'}
      aria-expanded={isOpen}
      {...props}
    >
      <PanelLeft size={18} />
    </button>
  )
}

interface ListProps {
  pages: Pages
  beforeOpening: () => void
  onRemove: (calendar: Calendar) => void
}

function PageList({ pages, beforeOpening, onRemove }: ListProps) {
  const { calendars = [], calendar, notes = [], noteId } = pages
  const calendarsId = useId()
  const notesId = useId()

  // The note you're on is in the list from the start, but only stays if you write something.
  const isUnwritten = noteId !== null && pages.isNoteReady && !pages.note
  const listed = isUnwritten ? [...notes, { id: noteId, title: '' }] : notes

  function open(show: () => void) {
    beforeOpening()
    show()
  }

  return (
    <nav className="pages" aria-label="Calendars and notes">
      <h2 id={calendarsId}>Calendars</h2>
      <ul aria-labelledby={calendarsId}>
        {calendars.map((each) => (
          <CalendarRow
            key={each.id}
            calendar={each}
            isCurrent={noteId === null && each === calendar}
            onOpen={() => open(() => pages.openCalendar(each.id))}
            onRename={(name) => pages.rename(each, name)}
            onRemove={() => onRemove(each)}
          />
        ))}
      </ul>
      <NewCalendar
        onAdd={(name) => pages.newCalendar(name)}
        onOpen={(id) => open(() => pages.openCalendar(id))}
      />

      <h2 id={notesId}>Notes</h2>
      <ul aria-labelledby={notesId}>
        {listed.map((note) => (
          <li key={note.id} className="page-row">
            <PageButton name={nameOf(note)} isCurrent={note.id === noteId} onClick={() => open(() => pages.openNote(note.id))}>
              <FileText size={16} />
            </PageButton>
          </li>
        ))}
      </ul>
      <button type="button" className="page-button page-new" onClick={() => open(pages.startNote)}>
        <Plus size={16} />
        New note
      </button>
    </nav>
  )
}

interface PageButtonProps extends ComponentProps<'button'> {
  name: string
  isCurrent: boolean
}

/** A page in the list. The one you're on is marked, and scrolled into view. */
function PageButton({ name, isCurrent, children, ...props }: PageButtonProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isCurrent) button.current!.scrollIntoView({ block: 'nearest' })
  }, [isCurrent])
  return (
    <button
      ref={button}
      type="button"
      className="page-button"
      title={name}
      aria-current={isCurrent ? 'page' : undefined}
      {...props}
    >
      {children}
      <span className="page-name">{name}</span>
    </button>
  )
}

interface CalendarRowProps {
  calendar: Calendar
  isCurrent: boolean
  onOpen: () => void
  onRename: (name: string) => void
  onRemove: () => void
}

function CalendarRow({ calendar, isCurrent, onOpen, onRename, onRemove }: CalendarRowProps) {
  const { name } = calendar
  const canRemove = calendar.id !== MAIN_CALENDAR
  const choices = canRemove ? 'Rename or delete' : 'Rename'
  const [renaming, setRenaming] = useState(false)
  const menuId = useId()
  const more = useRef<HTMLButtonElement>(null)

  if (renaming) {
    return (
      <li>
        <NameBox
          name={name}
          onDone={(newName, how) => {
            flushSync(() => setRenaming(false))
            if (how === 'key') more.current?.focus()
            if (newName && newName !== name) onRename(newName)
          }}
        />
      </li>
    )
  }

  function placeMenu(event: ToggleEvent<HTMLElement>) {
    const { bottom, left } = more.current!.getBoundingClientRect()
    event.currentTarget.style.top = `${Math.min(bottom + 4, innerHeight - 110)}px`
    event.currentTarget.style.left = `${Math.min(left, innerWidth - 176)}px`
  }

  return (
    <li className="page-row">
      <PageButton name={name} isCurrent={isCurrent} onClick={onOpen}>
        <CalendarDays size={16} />
      </PageButton>
      <button
        ref={more}
        type="button"
        className="icon-button page-more"
        popoverTarget={menuId}
        aria-label={`${choices} “${name}”`}
        title={choices}
      >
        <Ellipsis size={16} />
      </button>
      <div id={menuId} className="menu page-menu" popover="auto" onBeforeToggle={placeMenu}>
        <button
          type="button"
          className="menu-item"
          popoverTarget={menuId}
          popoverTargetAction="hide"
          onClick={() => setRenaming(true)}
        >
          <Pencil size={16} />
          Rename
        </button>
        {canRemove && (
          <button
            type="button"
            className="menu-item"
            popoverTarget={menuId}
            popoverTargetAction="hide"
            onClick={onRemove}
          >
            <Trash2 size={16} />
            Delete
          </button>
        )}
      </div>
    </li>
  )
}

/** "New calendar", which turns into a box to type its name in. */
function NewCalendar({ onAdd, onOpen }: { onAdd: (name: string) => string; onOpen: (id: string) => void }) {
  const [naming, setNaming] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  if (naming) {
    return (
      <NameBox
        onDone={(name, how) => {
          flushSync(() => setNaming(false))
          if (how === 'key') button.current?.focus()
          if (!name) return
          const id = onAdd(name)
          // If you left by clicking something else, that shouldn't change under your mouse.
          if (how === 'key') onOpen(id)
        }}
      />
    )
  }

  return (
    <button ref={button} type="button" className="page-button page-new" onClick={() => setNaming(true)}>
      <Plus size={16} />
      New calendar
    </button>
  )
}

interface NameBoxProps {
  name?: string
  /** Called once: with what you typed, or null to leave things as they were. */
  onDone: (name: string | null, how: 'key' | 'leaving') => void
}

/** For typing a calendar's name in its place in the list. Enter or leaving keeps it, Esc doesn't. */
function NameBox({ name = '', onDone }: NameBoxProps) {
  const [typed, setTyped] = useState(name)
  const isDone = useRef(false)

  function finish(newName: string | null, how: 'key' | 'leaving') {
    if (isDone.current) return // some browsers say you left the box when it's removed
    isDone.current = true
    onDone(newName, how)
  }

  function finishOnLeave(event: FocusEvent) {
    const switchedApp = event.target === document.activeElement
    if (!switchedApp) finish(typed.trim(), 'leaving')
  }

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault() // or the whole sidebar would close
    finish(null, 'key')
  }

  return (
    <form
      className="name-box"
      onSubmit={(event) => {
        event.preventDefault()
        finish(typed.trim(), 'key')
      }}
    >
      <input
        aria-label="Calendar name"
        placeholder="Calendar name"
        value={typed}
        maxLength={MAX_CALENDAR_NAME}
        autoComplete="off"
        enterKeyHint="done"
        autoFocus
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={finishOnLeave}
        onKeyDown={cancelOnEscape}
      />
    </form>
  )
}
