import { Plus } from 'lucide-react'
import { useEffect, useState, type MouseEvent, type Ref } from 'react'
import { addDays, formatDay, isWeekend, monthOf, shortMonthName, type Day, type Month } from '../lib/dates.ts'
import { useDropZone } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'
import { Composer } from './Composer.tsx'
import { MonthScroller, type Scroller } from './MonthScroller.tsx'
import { TaskList } from './TaskList.tsx'

interface Props {
  ref: Ref<Scroller>
  month: Month
  onMonth: (month: Month) => void
  today: Day
  byDay: Map<Day, Task[]>
}

/** The full calendar, for screens wide enough to read task names inside each day. */
export function MonthView({ byDay, ...scroller }: Props) {
  const { month, today } = scroller
  // The day with an open "new task" box, if any.
  const [addingTo, setAddingTo] = useState<Day | null>(null)

  return (
    <div className="month">
      <MonthScroller {...scroller}>
        {(day) => (
          <DayCell
            day={day}
            isToday={day === today}
            isOutside={monthOf(day) !== month}
            tasks={byDay.get(day) ?? []}
            adding={addingTo === null ? 'none' : addingTo === day ? 'here' : 'elsewhere'}
            onAdd={() => setAddingTo(day)}
            onClose={() => setAddingTo((current) => (current === day ? null : current))}
          />
        )}
      </MonthScroller>
    </div>
  )
}

interface DayCellProps {
  day: Day
  isToday: boolean
  isOutside: boolean
  tasks: Task[]
  /** Where a "new task" box is open right now. */
  adding: 'here' | 'elsewhere' | 'none'
  onAdd: () => void
  onClose: () => void
}

function DayCell({ day, isToday, isOutside, tasks, adding, onAdd, onClose }: DayCellProps) {
  const { dropIndex, zoneProps } = useDropZone(day, tasks)
  // Tab only visits the month on show, not the ones ready above and below it.
  const tabIndex = isOutside ? -1 : 0

  // If you scroll far away with the box open, it shouldn't be open again when you're back.
  useEffect(() => onClose, [])

  // These react to the mouse going down, not to the finished click. An open box
  // closes in between, which moves the rows and could make the click miss.
  function openBox(event: MouseEvent) {
    event.preventDefault() // keeps the cursor in the box that opens
    onAdd()
  }

  function clickEmptySpace(event: MouseEvent) {
    if (event.button !== 0 || (event.target as Element).closest('.card, .composer, button')) return
    // If a box is open somewhere, this click only closes it.
    if (adding === 'none') openBox(event)
  }

  return (
    <section
      className="day"
      aria-label={formatDay(day)}
      data-today={isToday || undefined}
      data-outside={isOutside || undefined}
      data-weekend={isWeekend(day) || undefined}
      data-last-week={monthOf(addDays(day, 7)) !== monthOf(day) || undefined}
      data-last-day={monthOf(addDays(day, 1)) !== monthOf(day) || undefined}
      data-receiving={dropIndex !== null || undefined}
      onMouseDown={clickEmptySpace}
      {...zoneProps}
    >
      <header className="day-top">
        <button
          type="button"
          className="day-add"
          tabIndex={tabIndex}
          aria-label={`Add a task on ${formatDay(day)}`}
          onMouseDown={openBox}
          onClick={onAdd}
        >
          <Plus size={16} />
        </button>
        <time className="day-number" dateTime={day} aria-current={isToday ? 'date' : undefined}>
          {day.endsWith('-01') ? `${shortMonthName(day)} 1` : Number(day.slice(-2))}
        </time>
      </header>
      <TaskList tasks={tasks} dropIndex={dropIndex} tabIndex={tabIndex} />
      {adding === 'here' && <Composer date={day} placeholder="New task" tasksAbove={tasks?.length} onClose={onClose} />}
    </section>
  )
}
