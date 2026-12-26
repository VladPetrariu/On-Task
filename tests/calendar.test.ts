// Runs the command-line tool for real, against the local Firebase emulators.

import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, test } from 'node:test'
import { parseEnv, promisify } from 'node:util'
import { COLORS } from '../src/storage/tasks.ts'
import { connectLink, readConnectLink } from '../src/storage/connectLink.ts'

const folder = mkdtempSync(join(tmpdir(), 'on-task-'))
after(() => rmSync(folder, { recursive: true }))

// The tool asks the computer what day it is, and this answers instead.
const [today, tomorrow] = ['2026-12-31', '2027-01-01']
writeFileSync(join(folder, 'date'), `#!/bin/sh\necho ${today}\n`, { mode: 0o755 })

const env = {
  ...process.env,
  ...parseEnv(readFileSync('.env.emulator', 'utf8')),
  ON_TASK_FOLDER: join(folder, 'settings'),
  PATH: folder + delimiter + process.env.PATH,
}

/** Runs one command and gives back what it printed. */
async function calendar(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(process.execPath, ['cli/calendar.ts', ...args], { env })
  return stdout.trim()
}

/** Runs a command that should be refused, and checks the reason it gives. */
async function refuses(args: string[], reason: RegExp) {
  await assert.rejects(calendar(...args), ({ stderr }) => {
    assert.match(stderr, reason)
    assert.doesNotMatch(stderr, /\n +at /, 'explains the problem instead of showing a crash')
    return true
  })
}

/** What the app does when you're signed in and click Connect. */
async function clickConnect(tool: string) {
  const person = JSON.stringify({ sub: email, email })
  const signUp = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      postBody: `providerId=google.com&id_token=${encodeURIComponent(person)}`,
      requestUri: 'http://localhost',
      returnSecureToken: true,
    }),
  })
  const { refreshToken } = await signUp.json()
  return fetch(tool, { method: 'POST', body: new URLSearchParams({ refreshToken }) })
}

// New on every run, in case the emulators are still running from last time.
const email = `person-${process.pid}@example.com`

const idIn = (printed: string) => /^ {2}(?:Id: )?(\w{20})\b/m.exec(printed)![1]!

test('a connect link can only point at this computer', () => {
  const link = connectLink('https://app.example', 50123, 'a-1b2c')
  assert.equal(readConnectLink(link), 'http://localhost:50123/a-1b2c')
  for (const trick of ['80@evil.example/.k', '80.k@evil.example', '.k', '80', '80.', '80.k/..', '80.k?x', '-1.k', '80.k#x']) {
    assert.equal(readConnectLink(`https://app.example/connect#${trick}`), null, trick)
  }
  assert.equal(readConnectLink('https://app.example/#50123.a-1b2c'), null)
})

test('it says what to do when it isn’t connected', () => refuses(['list'], /Not connected yet.*connect/))

test('it connects once you allow it in the app', async () => {
  const connecting = spawn(process.execPath, ['cli/calendar.ts', 'connect', '--no-open'], { env })
  let printed = ''
  connecting.stdout.on('data', (text) => (printed += text))
  while (!/connect#\S+\n/.test(printed)) await once(connecting.stdout, 'data')
  const tool = readConnectLink(/http\S+/.exec(printed)![0])!

  // Someone who doesn't know the key gets nowhere, and it keeps waiting for you.
  assert.equal((await clickConnect(new URL('/guess', tool).href)).status, 404)
  assert.equal((await fetch(tool)).status, 404)

  assert.match(await (await clickConnect(tool)).text(), /Connected/)
  assert.deepEqual(await once(connecting, 'exit'), [0, null])
  assert.ok(printed.includes(`Connected to ${email}, which has 0 tasks.`), printed)

  const [file] = readdirSync(env.ON_TASK_FOLDER)
  assert.equal(statSync(join(env.ON_TASK_FOLDER, file!)).mode & 0o777, 0o600, 'only you can read the saved sign-in')
})

test('a task can be added, changed, finished and deleted', async () => {
  const id = idIn(await calendar('add', 'Pack', 'bags', '--day', 'tomorrow', '--colour', 'red', '--subtask', 'Socks', '--subtask', 'Charger'))
  assert.match(await calendar('list', tomorrow), /\[ ] Pack bags {2}\(red, 0\/2 subtasks done\)/)

  await calendar('edit', id, '--name', 'Pack everything', '--notes', 'Trains leave\nat 9:40', '--check', '2', '--remove-subtask', '1', '--subtask', 'Tickets')
  const shown = await calendar('show', id)
  assert.match(shown, /\[ ] Pack everything/)
  assert.match(shown, /Colour: red/)
  assert.match(shown, /1\. \[x] Charger\n {4}2\. \[ ] Tickets/)
  assert.match(shown, /Notes:\n {4}Trains leave\n {4}at 9:40/)

  assert.match(await calendar('done', id), /\[x] Pack everything/)
  assert.match(await calendar('undone', id), /\[ ] Pack everything/)
  assert.match(await calendar('edit', id, '--day', 'none', '--colour', 'none'), /^Anytime\n {2}\w+ {2}\[ ] Pack everything {2}\(1\/2/)

  assert.match(await calendar('delete', id), /Deleted this task[^]*Trains leave/)
  await refuses(['show', id], /no task with the id/)
})

test('a task can have any of the colours', async () => {
  const help = await calendar()
  const id = idIn(await calendar('add', 'Paint'))
  for (const colour of COLORS) {
    assert.match(help, new RegExp(`--colour .*${colour}`))
    assert.match(await calendar('edit', id, '--colour', colour), new RegExp(`Paint {2}\\(${colour}\\)`))
  }
  await calendar('delete', id)
})

test('list understands days, ranges, months and the Anytime list', async () => {
  await Promise.all([
    calendar('add', 'New Year', '--day', '2031-01-01'),
    calendar('add', 'Last day', '--day', '2031-01-31'),
    calendar('add', 'Next month', '--day', '2031-02-01'),
    calendar('add', 'Someday'),
    calendar('add', 'Right now', '--day', 'today'),
  ])
  const titles = async (...when: string[]) =>
    JSON.parse(await calendar('list', ...when, '--json')).map((task: { title: string }) => task.title)
  const [month, range, day, anytime, soon, all, empty] = await Promise.all([
    titles('2031-01'),
    titles('2031-01-31..2031-02-28'),
    titles('2031-01-01'),
    titles('anytime'),
    titles(),
    titles('all'),
    calendar('list', '2031-06'),
  ])
  assert.deepEqual(month, ['New Year', 'Last day'])
  assert.deepEqual(range, ['Last day', 'Next month'])
  assert.deepEqual(day, ['New Year'])
  assert.deepEqual(anytime, ['Someday'])
  assert.deepEqual(soon, ['Right now', 'Someday'])
  assert.deepEqual(all, ['Right now', 'New Year', 'Last day', 'Next month', 'Someday'])
  assert.equal(empty, 'No tasks.')
  assert.match(await calendar('list', 'today'), /^Thursday, December 31, 2026 \(today\)\n.*Right now/)
})

test('mistakes are explained, and nothing is changed', async () => {
  const id = idIn(await calendar('add', 'Stay the same', '--day', '2032-05-05'))
  await Promise.all([
    refuses(['add'], /needs a name/),
    refuses(['add', 'x'.repeat(501)], /too long/),
    refuses(['add', 'Party', '--day', 'friday'], /“friday” isn’t a day/),
    refuses(['add', 'Party', '--day', '2032-02-30'], /isn’t a day/),
    refuses(['add', 'Party', '--colour', 'green'], /isn’t one of the colours/),
    refuses(['edit', id], /Nothing to change/),
    refuses(['edit', id, '--check', '1'], /no subtask 1/),
    refuses(['edit', id, '--name', 'Two', 'words'], /one task/),
    refuses(['done', id, 'missing'], /no task with the id missing/),
    refuses(['delete', id, 'missing'], /no task with the id missing/),
    refuses(['delete'], /Which task/),
    refuses(['done', id, '--notes', 'Lost'], /Unknown option/),
    refuses(['tidy'], /no “tidy” command/),
  ])
  assert.equal(await calendar('list', '2032-05'), `Wednesday, May 5, 2032\n  ${id}  [ ] Stay the same`)
})

test('every task can be saved to a file, never over an existing one', async () => {
  const file = join(folder, 'tasks.csv')
  assert.match(await calendar('export', file), /Saved 6 tasks/)
  const contents = readFileSync(file, 'utf8')
  assert.match(contents, /Stay the same,2032-05-05,My calendar/)
  await refuses(['export', file], /already exists/)
  assert.equal(readFileSync(file, 'utf8'), contents)
  await refuses(['export', join(folder, 'tasks.txt')], /ends in .csv or .json/)
})

test('tasks can be put in different calendars, and each can be seen on its own', async () => {
  assert.equal(await calendar('calendars'), 'My calendar  (6 tasks)')
  assert.doesNotMatch(await calendar('list', '2032-05'), /My calendar/, 'with one calendar there’s nothing to say')

  assert.match(await calendar('add-calendar', 'Film', 'club'), /Added the calendar “Film club”/)
  const id = idIn(await calendar('add', 'Book the room', '--day', '2032-05-05', '--calendar', 'film club', '--colour', 'red'))
  const both = await calendar('list', '2032-05')
  assert.match(both, /Stay the same {2}\(in My calendar\)/)
  assert.match(both, /Book the room {2}\(in Film club, red\)/)
  assert.doesNotMatch(await calendar('list', '2032-05', '--calendar', 'Film club'), /Stay the same/)
  assert.doesNotMatch(await calendar('list', '2032-05', '--calendar', 'My calendar'), /Book the room/)
  assert.equal(await calendar('calendars'), 'My calendar  (6 tasks)\nFilm club  (1 task)')

  assert.match(await calendar('edit', id, '--calendar', 'my calendar'), /in My calendar/)
  assert.match(await calendar('show', id), /Calendar: My calendar/)
  assert.match(await calendar('delete', id), /Calendar: My calendar/)

  await Promise.all([
    refuses(['add-calendar'], /needs a name/),
    refuses(['add-calendar', 'x'.repeat(101)], /too long/),
    refuses(['add-calendar', 'FILM CLUB'], /already have a calendar called “FILM CLUB”/),
    refuses(['add', 'Lost', '--calendar', 'Work'], /no calendar called “Work”. You have: My calendar, Film club/),
    refuses(['list', '--calendar', 'Work'], /no calendar called/),
  ])
  assert.doesNotMatch(await calendar('list', 'all'), /Lost/)
})

test('notes can be read, added and changed', async () => {
  assert.equal(await calendar('notes'), 'No notes.')
  const id = idIn(await calendar('add-note', 'Films', 'to', 'see', '--text', 'Amélie'))
  assert.equal(await calendar('notes'), `${id}  Films to see`)

  await calendar('edit-note', id, '--append=- Up\n- Heat')
  assert.match(await calendar('show-note', id), /^Films to see\n {2}Id: \w+\n\nAmélie\n- Up\n- Heat$/)
  assert.match(await calendar('edit-note', id, '--title', 'Seen', '--text', 'None yet'), /^Seen\n[^]*\n\nNone yet$/)
  assert.equal(JSON.parse(await calendar('show-note', id, '--json')).text, 'None yet')

  await Promise.all([
    refuses(['add-note'], /needs a name/),
    refuses(['add-note', 'Long', '--text', 'x'.repeat(100_001)], /too long for a note/),
    refuses(['edit-note', id], /Nothing to change/),
    refuses(['edit-note', id, 'more', '--text', 'x'], /one note at a time/),
    refuses(['edit-note', id, '--title', ''], /needs a name/),
    refuses(['edit-note', id, '--append', 'x'.repeat(100_000)], /too long for a note/),
    refuses(['show-note', 'missing'], /no note with the id missing/),
    refuses(['show-note'], /Which note/),
  ])
  assert.match(await calendar('show-note', id), /None yet$/)
})

test('a backup has the calendars and notes too', async () => {
  const file = join(folder, 'backup.json')
  assert.match(await calendar('export', file), /Saved 6 tasks and 1 note to/)
  const { calendars, tasks, notes } = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(calendars.map(({ name }: { name: string }) => name), ['My calendar', 'Film club'])
  assert.deepEqual([tasks.length, notes.length, notes[0].title], [6, 1, 'Seen'])
})

test('after disconnecting, this computer can’t see anything', async () => {
  await calendar('disconnect')
  await refuses(['list'], /Not connected yet/)
})
