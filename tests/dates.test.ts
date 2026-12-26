import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays,
  addMonths,
  FIRST_DAY,
  isRealDay,
  isWeekend,
  LAST_DAY,
  monthOf,
  toDate,
  toDay,
  weeksOf,
} from '../src/lib/dates.ts'

test('a month starts with the week its 1st is in', () => {
  assert.deepEqual(weeksOf('2026-12'), ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'])
  assert.deepEqual(weeksOf('2027-01'), ['2026-12-27', '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24'])
})

test('a month that starts on Sunday shares no week with the one before', () => {
  assert.equal(weeksOf('2026-01').at(-1), '2026-01-25')
  assert.equal(weeksOf('2026-02')[0], '2026-02-01')
})

test('scrolling from one end to the other shows every week once', () => {
  let expected = weeksOf(monthOf(FIRST_DAY))[0]!
  for (let month = monthOf(FIRST_DAY); month <= monthOf(LAST_DAY); month = addMonths(month, 1)) {
    for (const week of weeksOf(month)) {
      assert.equal(week, expected, month)
      assert.equal(toDate(week).getDay(), 0, week)
      expected = addDays(week, 7)
    }
  }
})

test('moving by days and months crosses year ends and leap days', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  assert.equal(addMonths('2026-12', 1), '2027-01')
  assert.equal(addMonths('2027-01', -1), '2026-12')
})

test('late at night still counts as the same day', () => {
  assert.equal(toDay(new Date(2026, 11, 24, 23, 59, 59)), '2026-12-24')
})

test('only days that exist are accepted', () => {
  assert.ok(isRealDay('2028-02-29'))
  for (const text of ['2026-02-29', '2026-13-01', '2026-1-1', 'tomorrow', '', '0202-12-24', '2100-01-01']) {
    assert.ok(!isRealDay(text), text)
  }
})

test('Saturday and Sunday are the weekend', () => {
  assert.ok(isWeekend('2026-12-26') && isWeekend('2026-12-27'))
  assert.ok(!isWeekend('2026-12-25') && !isWeekend('2026-12-28'))
})
