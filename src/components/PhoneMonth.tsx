import { daysInGrid, formatDay, monthOf, WEEKDAYS, type Day, type Month } from '../lib/dates.ts'
import { useDropZone } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'
import { Composer } from './Composer.tsx'
import { TaskList } from './TaskList.tsx'

interface Props {
  month: Month
  today: Day
  selected: Day
  onSelect: (day: Day) => void
  byDay: Map<Day, Task[]>
}

/** The calendar for small screens: a compact month, with the chosen day's tasks below. */
export function PhoneMonth({ month, today, selected, onSelect, byDay }: Props) {
  const tasks = byDay.get(selected) ?? []
  return (
    <div className="phone-month">
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div className="phone-days">
        {daysInGrid(month).map((day) => (
          <PhoneDay
            key={day}
            day={day}
            isToday={day === today}
            isOutside={monthOf(day) !== month}
            isSelected={day === selected}
            tasks={byDay.get(day) ?? []}
            onSelect={() => onSelect(day)}
          />
        ))}
      </div>
      <section className="phone-tasks" aria-labelledby="phone-day-name">
        <h2 id="phone-day-name">{formatDay(selected)}</h2>
        <TaskList tasks={tasks} />
        <Composer date={selected} placeholder="Add a task" tasksAbove={tasks.length} />
      </section>
    </div>
  )
}

interface PhoneDayProps {
  day: Day
  isToday: boolean
  isOutside: boolean
  isSelected: boolean
  tasks: Task[]
  onSelect: () => void
}

function PhoneDay({ day, isToday, isOutside, isSelected, tasks, onSelect }: PhoneDayProps) {
  const { dropIndex, zoneProps } = useDropZone(day, tasks)
  const count = tasks.length === 1 ? '1 task' : `${tasks.length} tasks`
  return (
    <button
      type="button"
      className="phone-day"
      aria-label={`${formatDay(day)}, ${count}`}
      aria-pressed={isSelected}
      data-today={isToday || undefined}
      data-outside={isOutside || undefined}
      data-receiving={dropIndex !== null || undefined}
      onClick={onSelect}
      {...zoneProps}
    >
      <span className="day-number">{Number(day.slice(-2))}</span>
      <span className="marks">
        {tasks.slice(0, 4).map((task) => (
          <span key={task.id} className="mark" data-color={task.color} data-done={task.done || undefined} />
        ))}
        {tasks.length > 4 && '+'}
      </span>
    </button>
  )
}
