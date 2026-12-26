import { Plus } from 'lucide-react'
import type { MouseEvent, Ref } from 'react'
import { useActions } from '../lib/actions.ts'
import { addDays, formatDay, isWeekend, monthOf, shortMonthName, type Day, type Month } from '../lib/dates.ts'
import { useDropZone } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'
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
  return (
    <div className="month">
      <MonthScroller {...scroller}>
        {(day) => (
          <DayCell
            day={day}
            isToday={day === today}
            isOutside={monthOf(day) !== month}
            tasks={byDay.get(day) ?? []}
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
}

function DayCell({ day, isToday, isOutside, tasks }: DayCellProps) {
  const { start } = useActions()
  const { dropIndex, zoneProps } = useDropZone(day, tasks)
  // Tab only visits the month on show, not the ones ready above and below it.
  const tabIndex = isOutside ? -1 : 0

  // Reacts to the mouse going down. An open task closes as it goes down on the dimmed
  // area, and the rest of that click can land on the day underneath.
  function pressEmptySpace(event: MouseEvent) {
    if (event.button !== 0 || (event.target as Element).closest('.card, button')) return
    event.preventDefault() // keeps the cursor in the name of the new task
    startOnce(event)
  }

  // The second half of a double click may have closed a task with its first half.
  function startOnce(event: MouseEvent) {
    if (event.detail < 2) start(day)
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
      onMouseDown={pressEmptySpace}
      {...zoneProps}
    >
      <header className="day-top">
        <button
          type="button"
          className="day-add"
          tabIndex={tabIndex}
          aria-label={`Add a task on ${formatDay(day)}`}
          onClick={startOnce}
        >
          <Plus size={16} />
        </button>
        <time className="day-number" dateTime={day} aria-current={isToday ? 'date' : undefined}>
          {day.endsWith('-01') ? `${shortMonthName(day)} 1` : Number(day.slice(-2))}
        </time>
      </header>
      <TaskList tasks={tasks} dropIndex={dropIndex} tabIndex={tabIndex} />
    </section>
  )
}
