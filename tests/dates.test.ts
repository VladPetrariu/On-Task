import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, addMonths, daysInGrid, isRealDay, isWeekend, toDate, toDay } from '../src/lib/dates.ts'

test('a month is drawn as whole weeks from Sunday to Saturday', () => {
  const december = daysInGrid('2026-12')
  assert.equal(december[0], '2026-11-29')
  assert.equal(december.at(-1), '2027-01-02')
  assert.equal(december.length, 35)
})

test('a month that starts on Sunday and ends on Saturday gets no extra weeks', () => {
  const february = daysInGrid('2026-02')
  assert.equal(february[0], '2026-02-01')
  assert.equal(february.at(-1), '2026-02-28')
  assert.equal(february.length, 28)
})

test('every grid in ten years has whole weeks and no repeated or skipped day', () => {
  for (let month = '2024-01'; month < '2034-01'; month = addMonths(month, 1)) {
    const days = daysInGrid(month)
    assert.equal(days.length % 7, 0, month)
    assert.equal(new Set(days).size, days.length, month)
    assert.equal(toDate(days[0]!).getDay(), 0, month)
    days.slice(1).forEach((day, index) => assert.equal(day, addDays(days[index]!, 1)))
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
