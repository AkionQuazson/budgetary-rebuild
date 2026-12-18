# Budgetary

Envelope budgeting on the web. Every expense goes into a category (an envelope)
with an optional monthly limit. Income is logged on its own, either by itself
on a schedule or by hand, so you always know what came in, what went out and
what is left.

This is a full rebuild of the original `budgetary` project (React + Express),
with the issues from that version fixed. See [Changes from the original](#changes-from-the-original).

## Features

- **Accounts.** Register and log in. Every piece of data belongs to one user,
  and the API never shows it to anyone else.
- **Transactions.** Add, edit and delete expenses and refunds. Filter by
  month, by category (a parent includes its subcategories) or by uncategorized
  only, and search descriptions and notes. Select many to move them into a
  category at once. Export the current view to CSV.
- **Categories.** Top-level categories are envelopes with an optional monthly
  budget and a color. Subcategories (one level) split an envelope up and count
  toward its budget. A starter set is one click away.
- **Income.**
  - *Recurring sources* (weekly, every two weeks, monthly) log a payment on
    every payday by themselves, including past paydays from the first date you
    give. Monthly paydays on the 29th–31st fall back to the last day of shorter
    months.
  - *Manual sources* (wages, side work) log nothing on their own. The
    dashboard reminds you when a month has no payment from one yet.
  - One-off income needs no source at all.
  - Any logged payment can be edited or deleted, and a deleted automatic payment
    is never logged again. Pausing a source skips the paydays you miss;
    changing its schedule never logs a payday twice.
- **Dashboard** for any month:
  - what's left to spend, income received, income still expected this month,
    what you spent, and budgeted vs. unassigned income
  - a progress bar for each envelope (on track, nearly there, over budget)
  - a 6-month income vs. spending chart with hover details and a table view
  - recent transactions
  - prompts to file uncategorized spending and to log missing manual income
- Light and dark themes follow your system setting. The layout works on phones.

## Getting started

Needs Node.js 20 or newer.

```powershell
npm install
npm run dev
```

Open http://localhost:5173 and create an account. `npm run dev` starts the
API on port 4005 and the Vite dev server on port 5173, which forwards `/api`
to the API.

Data lives in a single SQLite file, `server/data/budgetary.db`, created on
first run. Delete that file to start over.

### Configuration

Copy `server/.env.example` to `server/.env` to change these settings:

| Variable        | Default               | Purpose |
|-----------------|-----------------------|---------|
| `PORT`          | `4005`                | API port |
| `JWT_SECRET`    | a fixed dev value     | Signs login tokens. **Required** when `NODE_ENV=production`. |
| `DATABASE_FILE` | `./data/budgetary.db` | SQLite file, relative to `server/` |

### Production

```powershell
npm run build
$env:NODE_ENV = "production"; $env:JWT_SECRET = "<long random string>"; npm start
```

The API serves the built client from `client/dist`, so the whole app runs on
one port.

### Tests

```powershell
npm test
```

API tests run against an in-memory database with a pinned "today", so they
can step through paydays. They cover:

- auth and the shared login error
- isolation between users
- category rules
- money precision and validation
- filters and bulk categorizing
- income scheduling, pausing, rescheduling and deletion
- the monthly summary

## How it's built

```
server/                Express 5 + better-sqlite3
  src/db.js            schema and migrations (PRAGMA user_version)
  src/app.js           app factory (used by index.js and the tests)
  src/routes/          auth, categories, transactions, income, summary
  src/dates.js         calendar math for months and paydays
  src/validate.js      input checks; every message is user-facing
  test/                node:test suites
client/                React 19 + React Router 7, built with Vite
  src/api.js           fetch wrapper; handles 401s and an unreachable server
  src/auth.jsx         session, expiry timer, logout
  src/pages/           Dashboard, Transactions, Categories, Income, Login
  src/components/      forms, chart and meter, shared UI
```

Conventions:

- **Money is integer cents** in the database, the API and the client. It
  becomes dollars only for display, and typed amounts are parsed as strings,
  so totals are always exact.
- **Dates are `YYYY-MM-DD` strings** and months are `YYYY-MM`. Calendar math is
  done in UTC so daylight-saving changes can't shift a day.
- **Everything is referenced by ID**, never by name, so renaming a category
  keeps its transactions.

### API

All routes are under `/api` and, apart from `/auth`, need
`Authorization: Bearer <token>`. Errors come back as `{ "error": "message" }`.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | `{ username, password }` → `{ token, expiresAt, user }` |
| GET | `/auth/me` | current user |
| GET, POST | `/categories` | `{ name, color, parentId, monthlyBudgetCents, sortOrder }` |
| PATCH, DELETE | `/categories/:id` | delete takes subcategories with it; their transactions become uncategorized |
| GET | `/transactions?month=&category=&q=` | `category` is an id or `uncategorized` |
| POST | `/transactions` | `{ date, amountCents, description, categoryId, notes }`; negative = refund |
| PATCH, DELETE | `/transactions/:id` | |
| POST | `/transactions/categorize` | `{ ids: [...], categoryId }` |
| GET, POST | `/income/sources` | `{ name, cadence, amountCents, startDate, active }` |
| PATCH, DELETE | `/income/sources/:id` | `DELETE ?entries=delete` also removes its logged payments |
| GET | `/income/entries?month=` | |
| POST | `/income/entries` | `{ date, amountCents, sourceId, note }` |
| PATCH, DELETE | `/income/entries/:id` | |
| GET | `/summary?month=` | everything the dashboard shows |

## Changes from the original

- **Login worked by accident.** The auth provider wrapped the budget provider,
  so it called an `adjustIncome` that didn't exist and threw partway through
  logging in. That provider dependency is gone.
- **The logout timer never cleared** (it called `clearTimer`). The session timer
  is now cleared whenever the session changes. A token the server rejects logs
  you out with a message.
- **Data lived in `localStorage`**, shared by every account on the browser. All
  data is now stored on the server and scoped to its user.
- **Most API handlers were empty and the auth middleware was never used.**
  Every route is implemented, and all but sign-up and login require a valid
  token.
- **Budgets were keyed by name**, so renaming one cut off its transactions.
  Everything now uses IDs.
- **Money was floating point** (`0.1 + 0.2` showed up in totals). It's now
  integer cents.
- **Validation was missing or broken** (`budgetName.trim === ''` let empty
  names through). The server now checks every input.
- **Login errors told you whether a username existed.** There's now one shared
  message.
- **Sub-budget spending was always 0** on the budget page. Totals now come from
  the transactions.
- **Deleting a sub-budget misbehaved past the 10th one**, and random colors
  could be invalid hex. Both are fixed.

## Ideas for later

From the original `plans/todo.txt`:

- budget priority ordering (percentages before or after fixed amounts)
- rolling unspent envelope money into the next month
- the Tamagotchi-style companion
