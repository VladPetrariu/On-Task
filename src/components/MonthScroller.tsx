import {
  Fragment,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'
import {
  addDays,
  addMonths,
  FIRST_DAY,
  LAST_DAY,
  monthOf,
  monthsAround,
  WEEKDAYS,
  weeksOf,
  type Day,
  type Month,
} from '../lib/dates.ts'

/** Every month you can scroll to, with how many weeks it takes up. */
const MONTHS: { month: Month; weeks: number }[] = []
for (let month = monthOf(FIRST_DAY); month <= monthOf(LAST_DAY); month = addMonths(month, 1)) {
  MONTHS.push({ month, weeks: weeksOf(month).length })
}

export interface Scroller {
  /** Scrolls to a month. */
  show(month: Month): void
}

interface Props {
  ref: Ref<Scroller>
  /** The month on show, or the one it's on its way to. */
  month: Month
  /** Called when you scroll into another month. */
  onMonth: (month: Month) => void
  today: Day
  /** Draws one day. */
  children: (day: Day) => ReactNode
}

/**
 * The calendar as one long list of weeks that you scroll through.
 *
 * Only the months near the screen are drawn. The rest are empty but take up their
 * space, so the calendar is the same length wherever you are in it.
 */
export function MonthScroller({ ref, month, onMonth, today, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  // The month in the middle of the screen. This differs from `month` while
  // scrolling to one you asked for, as it passes the ones in between.
  const [passing, setPassing] = useState(month)
  const drawn = new Set([...monthsAround(month, 2), ...monthsAround(passing, 2)])

  // The month you asked for and how far down it is, until you scroll by hand.
  const goal = useRef<{ month: Month; top: number } | null>({ month, top: 0 })
  // The week at the top of the screen, how far down the calendar it is, and how much of
  // it is above the screen.
  const place = useRef<{ week: Element; top: number; hidden: number } | null>(null)
  // How far the calendar has been moved up to make room for what was added above you.
  const lifted = useRef(0)

  function look() {
    stay(false)
    if (box.current!.scrollTop <= 0) lower()
    const { top, bottom } = box.current!.getBoundingClientRect()
    const week = weekAt(box.current!, top)
    place.current = { week, top: topOf(week), hidden: top - week.getBoundingClientRect().top }
    const middle = weekAt(box.current!, (top + bottom) / 2).dataset.month!
    setPassing(middle)
    if (!goal.current) onMonth(middle)
  }

  function letGo() {
    goal.current = null
  }

  function scrollTo(target: Month, behavior: ScrollBehavior) {
    // Rounded up, so no sliver of the week before is left at the top.
    const top = Math.ceil(box.current!.scrollTop + distanceTo(box.current!, target, target === monthOf(today)))
    if (goal.current?.month === target && Math.abs(goal.current.top - top) < 1) return
    goal.current = { month: target, top }
    box.current!.scrollTo({ top, behavior })
  }

  function topOf(week: Element) {
    return week.getBoundingClientRect().top - box.current!.getBoundingClientRect().top + box.current!.scrollTop
  }

  /**
   * Keeps what you're looking at in place when the weeks above it change height.
   *
   * It does that by moving the whole calendar up by as much, because scrolling along
   * flickers in Safari if you're scrolling too. Only a new window size makes every week
   * above change, which is too much for that, but then you aren't scrolling.
   */
  function stay(isResized: boolean) {
    const { scrollTop } = box.current!
    let moved = 0
    if (place.current?.week.isConnected) {
      const { week, top, hidden } = place.current
      moved = topOf(week) - top
      // In an emptier calendar, a week can be so much shorter that none of it would be left on the screen.
      if (hidden >= week.getBoundingClientRect().height) {
        moved -= hidden
        place.current.hidden = 0
      }
    }
    if (Math.abs(moved) >= 1) {
      if (isResized) {
        box.current!.scrollTo({ top: scrollTop + moved, behavior: 'instant' })
      } else {
        lift(lifted.current + moved)
      }
      place.current!.top = topOf(place.current!.week)
    }
    if (goal.current) {
      const arrived = Math.abs(scrollTop - goal.current.top) < 2
      scrollTo(goal.current.month, arrived ? 'instant' : 'smooth')
    }
  }

  function lift(height: number) {
    lifted.current = height
    ;(box.current!.firstElementChild as HTMLElement).style.marginTop = `${-height}px`
  }

  /** Puts the calendar back down at the very top, or its first months would be out of reach. */
  function lower() {
    if (lifted.current === 0) return
    const top = box.current!.scrollTop + lifted.current
    lift(0)
    box.current!.scrollTo({ top, behavior: 'instant' })
  }

  /** Chrome can overshoot if it's sent somewhere else while still moving. */
  function settle() {
    const top = goal.current?.top ?? box.current!.scrollTop
    if (Math.abs(top - box.current!.scrollTop) >= 1) box.current!.scrollTo({ top, behavior: 'instant' })
  }

  useImperativeHandle(ref, () => ({
    show(target) {
      if (target < MONTHS[0]!.month || target > MONTHS.at(-1)!.month) return
      const isClose = Math.abs(indexOf(target) - indexOf(passing)) <= 5 // every month on the way is drawn
      const glides = isClose && !matchMedia('(prefers-reduced-motion: reduce)').matches
      goal.current = null
      flushSync(() => onMonth(target)) // draws the weeks around it, so there's something to scroll to
      stay(false)
      scrollTo(target, glides ? 'smooth' : 'instant')
    },
  }))

  // Weeks grow when tasks load in, and with the window.
  const latestStay = useRef(stay)
  useLayoutEffect(() => {
    latestStay.current = stay
  })
  useLayoutEffect(() => {
    const observer = new ResizeObserver((changes) => {
      for (const { target, contentRect } of changes) {
        // Remembered for when this month is no longer drawn.
        const isDrawn = target !== box.current && target.childElementCount > 0
        if (isDrawn) (target as HTMLElement).style.setProperty('--seen', `${contentRect.height}px`)
      }
      latestStay.current(changes.some(({ target }) => target === box.current))
    })
    observer.observe(box.current!)
    for (const part of box.current!.children) observer.observe(part)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div
        ref={box}
        className="weeks"
        onScroll={look}
        onScrollEnd={settle}
        // Everything that can start a scroll by hand.
        onWheel={letGo}
        onTouchMove={letGo}
        onPointerDown={letGo}
        onKeyDown={letGo}
        onFocus={letGo}
        onDragOverCapture={letGo}
      >
        {MONTHS.map(({ month: each, weeks }) => (
          <div key={each} className="month-part" data-month={each} style={{ '--weeks': weeks } as CSSProperties}>
            {drawn.has(each) &&
              weeksOf(each).map((week) => (
                <div key={week} className="week" data-month={monthOf(addDays(week, 3))}>
                  {WEEKDAYS.map((weekday, index) => (
                    <Fragment key={weekday}>{children(addDays(week, index))}</Fragment>
                  ))}
                </div>
              ))}
          </div>
        ))}
      </div>
    </>
  )
}

function indexOf(month: Month): number {
  return MONTHS.findIndex((each) => each.month === month)
}

/** The week at a height on the screen, or its month if that isn't drawn yet. */
function weekAt(box: Element, y: number): HTMLElement {
  const isBelow = (element: Element) => element.getBoundingClientRect().bottom > y
  let first = 0
  let last = box.children.length - 1
  while (first < last) {
    const middle = Math.floor((first + last) / 2)
    if (isBelow(box.children[middle]!)) last = middle
    else first = middle + 1
  }
  const part = box.children[first]!
  return ([...part.children].find(isBelow) ?? part) as HTMLElement
}

/** How far to scroll to bring a month to the top of the screen. */
function distanceTo(box: Element, month: Month, hasToday: boolean): number {
  const view = box.getBoundingClientRect()
  const start = box.querySelector(`.month-part[data-month="${month}"]`)!.getBoundingClientRect().top - view.top
  const thisWeek = box.querySelector('[data-today]')?.closest('.week')?.getBoundingClientRect()
  if (!hasToday || !thisWeek) return start
  // A busy month can be taller than the screen, so go further if today wouldn't fit.
  return Math.max(start, Math.min(thisWeek.top - view.top, thisWeek.bottom - view.bottom))
}
