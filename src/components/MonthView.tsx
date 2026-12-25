import { Plus } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import {
  daysInGrid,
  formatDay,
  isWeekend,
  monthOf,
  shortMonthName,
  WEEKDAYS,
  type Day,
  type Month,
} from '../lib/dates.ts'
import { useDropZone } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'
import { Composer } from './Composer.tsx'
import { TaskList } from './TaskList.tsx'

interface Props {
  month: Month
  today: Day
  byDay: Map<Day, Task[]>
}

/** The full calendar, for screens wide enough to read task names inside each day. */
export function MonthView({ month, today, byDay }: Props) {
  // The day with an open "new task" box, if any.
  const [addingTo, setAddingTo] = useState<Day | null>(null)

  return (
    <div className="month">
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div className="days">
        {daysInGrid(month).map((day) => (
          <DayCell
            key={day}
            day={day}
            isToday={day === today}
            isOutside={monthOf(day) !== month}
            tasks={byDay.get(day) ?? []}
            adding={addingTo === null ? 'none' : addingTo === day ? 'here' : 'elsewhere'}
            onAdd={() => setAddingTo(day)}
            onClose={() => setAddingTo((current) => (current === day ? null : current))}
          />
        ))}
      </div>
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
      data-receiving={dropIndex !== null || undefined}
      onMouseDown={clickEmptySpace}
      {...zoneProps}
    >
      <header className="day-top">
        <button
          type="button"
          className="day-add"
          aria-label={`Add a task on ${formatDay(day)}`}
          onMouseDown={openBox}
          onClick={onAdd}
        >
          <Plus size={16} />
        </button>
        <time className="day-number" dateTime={day} aria-current={isToday ? 'date' : undefined}>
          {isOutside && day.endsWith('-01') ? `${shortMonthName(day)} 1` : Number(day.slice(-2))}
        </time>
      </header>
      <TaskList tasks={tasks} dropIndex={dropIndex} />
      {adding === 'here' && <Composer date={day} placeholder="New task" tasksAbove={tasks?.length} onClose={onClose} />}
    </section>
  )
}
