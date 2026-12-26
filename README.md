# On Task

A personal calendar for my tasks. It opens on my MacBook, my computer and my phone, and stays in sync between them.

I currently use Notion as my calendar and it works fine. I just wanted to create a personalized one for my own needs, where I can add the features I want.

![A month in On Task, with calendars and notes on the left, coloured tasks on the days and an Anytime list on the right](docs/desktop.png)

<p>
  <img src="docs/task.png" width="600" alt="A task opened up, showing its colour, day, subtasks and notes">
  <img src="docs/phone.png" width="191" alt="On Task on a phone, with the month on top and the day's tasks below">
</p>

<sub>The tasks in these pictures are made up.</sub>

## What it does

- **Calendar:** scroll through the months, add tasks to any day, and drag them around when plans change.
- **Colours:** red, orange, yellow, blue, purple, pink or none, to show what type of task it is.
- **Task done:** turns a task dark green so I can see what's left at a glance.
- **Details:** a task opens up with room for subtasks and notes. The plus on a day opens a new one the same way.
- **Anytime:** a list on the side for things I want to do that have no deadline. I can drag one onto a day once I know when.
- **Sidebar:** folds away, and holds my calendars and general notes. Each calendar has its own tasks and Anytime list.
- **Every device:** I sign in with Google and changes show up everywhere. It also works offline and catches up later.
- **Downloads:** the account menu saves all my tasks as a spreadsheet, or everything as a backup file.
- **Claude:** I can ask Claude Code to look at my calendars and notes, or change them for me.

## Try it

This runs the app with a pretend account and database, so nothing leaves your computer. You need [Node](https://nodejs.org) 22.18 or newer, Java 21 or newer, and the Firebase tools (`npm install -g firebase-tools`).

```bash
npm install
npm run dev
```

Open http://localhost:5173, choose **Continue with Google** and add any made-up account.

`npm test` runs the tests. It uses the same ports, so stop `npm run dev` first.

## Set up your own

It runs on Firebase's free plan.

1. Sign in and create a project:

   ```bash
   firebase login
   firebase projects:create
   firebase use --add
   ```

2. In the [Firebase console](https://console.firebase.google.com), go to **Security > Authentication > Sign-in method**, turn on **Google** and save.
3. Choose where your tasks are stored. [firebase.json](firebase.json) says `us-west1`, which is Oregon. If another [location](https://firebase.google.com/docs/firestore/locations) is closer to you, change it now, because it can't be changed later.
4. Register the app and show its settings. Copy `.env.example` to `.env.local` and fill them in:

   ```bash
   firebase apps:create WEB "On Task"
   firebase apps:sdkconfig WEB
   ```

5. Put it online. This also creates the database, and the second command should list it:

   ```bash
   npm run deploy
   firebase firestore:databases:list
   ```

   A new project takes a few minutes to get going. If the first command is refused or the second finds no database, wait a little and run both again.

6. Open `https://your-project.firebaseapp.com` on each device. To make it feel like a normal app, use **Add to Home Screen** on a phone or **Add to Dock** in Safari on a Mac, then open it from there. Sign in last, because the app you've added keeps its own sign-in.

Everyone who signs in gets their own private calendar. If it's only for you, turn off account creation in the console's Authentication settings once you've signed in.

## Let Claude use it

Connect once, then click **Connect** in the app when it opens:

```bash
node cli/calendar.ts connect
```

After that, open Claude Code in this folder and ask things like "what's on tomorrow?" or "add dentist on Friday". [CLAUDE.md](CLAUDE.md) tells it how, and to ask before deleting anything. To undo this, run `node cli/calendar.ts disconnect`.

## How it's built

React, TypeScript and Vite, with Firebase for signing in and syncing. Everything that reads or saves tasks, calendars and notes is in [src/storage](src/storage), so moving to another service would mean changing one folder.
