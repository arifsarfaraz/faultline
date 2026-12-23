# Working on Faultline

Read [README.md](README.md) for what it is and [docs/design.md](docs/design.md) for how it works.

## Rules

- The company data is a sample and is labelled so on the chart, on every screen size. Keep it that way. Events are real; never invent one.
- Never show a figure the model did not make. Outside the reach of the intensity equation the answer is "ask the site".
- Blue means covered, magenta means exposed. Nothing else uses them.
- Incidents and their entries are written only by server functions. Keep `assetAccess: protected` and password sign-in off.
- `packages/shared` runs in the browser and on the server, so it imports nothing from either.
- The demo is public. It shows `DemoNote`, reads no `.env` file and must not hold anything from a real workspace.
- `rayfin up` writes your app's address into `rayfin/rayfin.yml`. Leave that line out of commits.
- `packages/functions/src/types.ts` is generated. Change a signature in `function_app.ts`, then deploy the functions.

## Checks

`npm run typecheck`, `npm run build`, `npm run lint`, `npm test`. Type check and build share their output, so run them one after the other.
Saving a file reloads `npm run dev`, so do not time the app while editing.

Look at every changed screen by day, by night and at 390 px wide. `npm run demo` needs no sign-in.

## Things that cost time once

- Tables are named after the plural of the entity (`Sites`, `Incidents`). `key` needs brackets in T-SQL.
- `ctx.sql` returns at most 1,000 rows. `FOR JSON` is not cut.
- SQL dates come back without a zone. They are UTC.
- The data API returns 100 rows unless `.first(n)` says otherwise.
- Adding a required column to a table with rows leaves a hidden default, which stops the next deployment with "schema drift". Make it optional, or drop that constraint first.
- At times a connection to the platform never opens, and the call fails with a 502 after 21 seconds. `hedged()` sends a slow call again, so every call must be safe to repeat, and every new one should go through it.
- `scrollIntoView()` returns a promise in new versions of Chrome. An effect that returns it breaks the page.
- `position: absolute` labels for screen readers stretch the page unless the scrolling area is `position: relative`.

`rayfin docs search "<topic>"` searches the platform's own documentation.
