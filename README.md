# Grit Girl

A personal fitness journal for runs, walks and strength workouts, with cycle
tracking alongside your activity history.

## Log your movement

Record distance and time for runs and walks, or build a strength workout with
exercises, sets, reps, weights and timed holds. Add how a session felt, revisit
past workouts and edit your entries when needed.

Find exercises in the searchable library or add your own. Previous sets help
you pick up where you left off, and strength drafts survive a page reload.

## See your activity at a glance

Browse Day, Week, Month and Year views to see your workouts, totals and streaks.
Move between a single session and the bigger picture of your training.

<img src="docs/screenshots/week-ledger.webp" alt="Weekly ledger with daily activity bars, run, walk and strength entries, and weekly totals" width="390" />

*Weekly ledger preview with invented workout data.*

## Keep your cycle in view

Log period days and see cycle information alongside your workouts. Choose
whether to show estimated phases and predictions, and whether period-day marks
appear on your progress charts.

## Save your regular workouts

Save a favourite run, walk or strength routine as a **Regular** so you can log
it again without starting from scratch. See how often you use each routine
and when you last completed it.

## Follow your progress

Track running distance, time, run counts and average pace across logged weeks.
Explore strength progress for individual exercises to see how your weights,
reps and timed efforts change over time. Compare your starting and latest
performance, then explore your full history or focus on the last one or three
months. Weight and reps stay paired on the performance chart.

Open **Your progress** from Profile to explore your runs and lifts. Progress
views use your preferred units and first day of the week.

<img src="docs/screenshots/exercise-overview.webp" alt="Exercise progress overview comparing starting and latest squat and push-up performance" width="390" />

*Exercise overview with invented workout data.*

<img src="docs/screenshots/exercise-performance.webp" alt="Performance chart showing the same 40 kg load progressing from 3 to 4 to 6 reps, with a sample period-day marker" width="620" />

*Performance history with invented workouts and a sample cycle marker.*

## Share your week

Turn your weekly statement into an image to save or share, with activity totals
and highlights from your runs and lifts.

<img src="docs/screenshots/week-share.webp" alt="Sample weekly statement showing runs, walks, strength workouts and weekly totals" width="390" />

*Example share image with invented workout data.*

## Make it yours

Choose kilometres or miles, kilograms or pounds, and your preferred week start.
Keep your profile and body-weight entries together with your training history.
See your consistency over the last 28 days, with each training day marked once.

<img src="docs/screenshots/consistency.webp" alt="Profile consistency card showing three sample training days marked across the last 28 days" width="390" />

*Consistency preview with invented workout data.*

## Technical details

Built with Next.js, TypeScript, Tailwind CSS and Supabase, with Drizzle for
database access, Vitest for tests and Playwright for browser checks.

To run locally, install Node.js 22 or newer, pnpm and Docker, then run:

```bash
pnpm install
pnpm db:start
pnpm env:local
pnpm seed:exercises
pnpm dev
```

Open <http://localhost:3000>. Sign in with an email magic link from the local
Mailpit inbox at <http://127.0.0.1:54324>.

Useful checks: `pnpm lint`, `pnpm typecheck` and `pnpm test`. Database and browser
checks are available through `pnpm test:db` and `pnpm test:e2e` and require the
local stack. Database migrations live in `db/migrations/`.

The exercise library includes public-domain data from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), licensed under
The Unlicense. See [the library notes](data/vendor/free-exercise-db/README.md).
