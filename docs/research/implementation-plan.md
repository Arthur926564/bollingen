# Evidence-based habits — implementation plan (draft v1, 2026-12-17)

**Status:** reviewed once by a reviewing agent against the code: _approve with changes_. The
changes below are folded into the implementation; the owner asked for implementation to start once
the reviewer approved. Owner decisions O1–O16 are taken as recommended and recorded in the D
entries, so each can be revisited.

## Review round 1: changes adopted

1. **Every commit passes `tsc`.** Fields added to types the frontend builds as literals
   (`ReviewInput`, `SessionLog`) are either `Option` with `#[ts(optional)]` or the TS literal
   changes in the same commit. Entity literals (`start`, `pause_at`) change with the entity.
2. **Base branch:** stacked on `feat/platform-ui` (11 commits ahead of `main`, unmerged, and it
   touches the same views). Merge `feat/platform-ui` first, then retarget.
3. **No `RunRules`.** Repair and reserve weeks (O1, O2: off) are not built; the plain rule only.
4. **"Ended early" means abandoned, everywhere** (the log heading, the review count, Recent
   sessions). The next-step field (O13) shows when a session was abandoned _or_ its timer fell
   short of the planned length, but the copy doesn't call the second case "ended early".
5. **Pause note:** saved on blur and before any resume; Enter saves and blurs; capped at 280
   characters; the log form prefills only from the pause open when the session ended; the
   "You stopped at" line shows the latest non-empty note of the session.
6. **Scoreboard figures:** `longest_run` is all-time (D36); a new user in a met first week sees
   "1 of 1".
7. **Start form:** at most three context lines (pick-up, plan, timer, welcome, in that order);
   the timer line says "Your last 10 sessions started here".
8. **Docs for O9:** `README.md` and `docs/guide.md` "focus quality from 1 to 5" updated too.
9. **#4's plan line shows from `week_start + 7`** (the week it was written for), not from the
   review's completion.
10. **#3's table counts deep blocks in the planner only:** days never opened show "–" even if
    weekly rules would have planned them (said in D37 and the guide).

Plans Tier 1 of [the research synthesis](README.md) (items #1–#5), checked against the code on
`feat/platform-ui` (2ed2637), and outlines Tier 2 (#6–#11). **Nothing here is decided.** Each
item lists options with a recommendation; the owner decisions are collected at the end. Nothing is
built until they are made. File references are `path:line` as read on 2026-12-17.

## Recommendation

1. Build in four PRs, in the synthesis's order: **#1**, then **#2 + #3**, then **#4**, then
   **#5**. The code confirms it: #1–#3 need no migration; #4 and #5 each add one
   (`0009`, `0010`) on different tables, so they don't collide, but they must be numbered in the
   order they merge.
2. Add one small read-only IPC command in the first PR, **`focus_context`**, that each later PR
   extends (welcome back → planned vs timer → this week's if-then → where you stopped). The start
   form then gets all its context lines from one place instead of four commands.
3. No new settings and no changed defaults. Everything is derived from data already stored, or
   stored in new columns whose defaults leave old rows valid. Your existing data, Hyprland rules
   (mini window stays 320 × 48) and one-keystroke actions behave as today.
4. Branch `feat/habits-scoreboard` (and so on) off `main` after `feat/platform-ui` merges. Every
   commit passes `make check`; copy changes carry their e2e updates in the same commit, so
   `make e2e` never breaks at a commit boundary.

## Where the synthesis is wrong or incomplete about the code

- **#1 touches more than one label.** The streak is in `score.rs:30-52`, `Scoreboard.streak_weeks`
  (`scoreboard/mod.rs:67,154`), the binding `src/bindings/Scoreboard.ts`, `ScoreboardView.tsx:33`,
  e2e `m3-scoreboard.e2e.mjs:35,42`, `docs/guide.md:19,54` ("how many weeks in a row"),
  `README.md:31` ("weeks on target in a row") and `PLAN.md`/`PROGRESS.md`.
- **#2: there are no focus averages today.** Nothing averages the 1–5 rating. The only one-decimal
  figure is urges per deep hour (`ReviewView.tsx:224`). "No averages to one decimal" is a rule
  for later work (#9), not a change. The rating is stored as `quality` and labelled "Quality of
  focus" with words Scattered…Absorbed (`LogForm.tsx:7,59`).
- **#3: the first plan is partly stored.** Revision 1 is kept read-only once you re-plan
  (`planner/mod.rs:429-449`). Until then it is edited in place, and its past is not locked
  (`plan.rs:145-147`: `cutoff` is `None` for revision 1, Q8). So "first revision" vs "latest
  revision" is a real choice (decision O7).
- **#3: `planner::load` writes.** For today or later it fills the day from your weekly rules
  (`planner/mod.rs:222-226`). The review's planned-vs-logged numbers need a read-only query, not
  `load`, or a review on Friday would materialise Saturday and Sunday.
- **#4: the answer is shown back, once.** `to_change` appears under "Earlier reviews"
  (`ReviewView.tsx:168`), collapsed. It is never shown during the week or asked about. And
  storing an if-then cleanly needs two text columns plus the answer, not one column (decision O10).
- **#5: the log form is where "unfinished" can be asked.** Ending from the tray or a hotkey
  never asks anything. The log form always opens in the main window afterwards (`Focus.tsx:46-55`).
  So the next-step line can sit in the log form without touching any one-keystroke path.
- **Lapse wording is mostly neutral already.** Nothing says "failed". Three phrases lean toward a
  verdict: "short of the target" (`WeekChart.tsx:47`), "never logged (they count for nothing)"
  (`ReviewView.tsx:208`), and "Abandoned session" (`LogForm.tsx:37`).

---

## #1 A forgiving Scoreboard

### Behaviour and copy (proposed)

The Scoreboard stat row (`ScoreboardView.tsx:31-38`) becomes:

| Stat     | Today                         | Proposed                                                                                                                                                            |
| -------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headline | "Weeks on target in a row: 0" | **"Weeks on target, last 12"**: `3` with "of 11" under it                                                                                                           |
| Run      | (same number)                 | One muted line below the stat row: "Current run 3 weeks · longest 9". If the current run is 0: "Longest run 9 weeks" only. No line before the first week on target. |

- **"of N"** counts the weeks in the 12-week window that are finished and not before your
  first logged day, plus the current week once it is met. A new user sees "1 of 2", not
  "1 of 12". The current week never counts against you before it's over (as D14 does today).
- **Welcome back**, one quiet line, no number of days, no badge:
  - On the start form, when your last session (any status) is 8 or more days old: _"Welcome
    back. Your earlier weeks stay in your record."_
  - On the Scoreboard, during the week you come back (a session after 7 or more empty days):
    the same sentence under the stat row.
- **Neutral lapse wording** (copy only):
  - Log form of an abandoned session: the "Distractions you noticed" field is labelled
    **"What got in the way? (optional)"**. It still writes `distraction_notes`, so the review's
    "From your session logs" list shows it. Heading "Abandoned session" → **"Session ended
    early"** (decision O4). The button stays "Abandon" with key `A` (D11, Q5).
  - `WeekChart.tsx:47` "5 h 45 min short of the target" → **"5 h 45 min under the target"**.
  - `ReviewView.tsx:208` "never logged (they count for nothing)" → **"not logged, so not
    counted"**.

### Core

`crates/core/src/scoreboard/score.rs` (pure):

```rust
pub struct WeeksOnTarget { pub met: u32, pub of: u32, pub current_run: u32, pub longest_run: u32 }

pub fn weeks_on_target(daily: &DailyMinutes, targets: &BTreeMap<NaiveDate, i64>,
                       today: NaiveDate, first_day: Weekday, window: u64,
                       rules: RunRules) -> WeeksOnTarget;

/// Some when the last session is ≥ 8 days old, or this week's first session followed ≥ 7 empty days.
pub fn welcome_back(session_days: &BTreeSet<NaiveDate>, today: NaiveDate,
                    first_day: Weekday) -> Option<WelcomeBack>;   // WelcomeBack { returned: bool }
```

`RunRules { repair: bool, reserve_every: Option<u32> }` carries decisions O1/O2. With the
recommended options both are off, but the function is written so turning them on later is one
line. `week_streak` stays until the UI commit, then goes.

`scoreboard::load` (`mod.rs:140-159`) fills `Scoreboard.weeks: WeeksOnTarget` and
`welcome_back`; `session_days(conn)` is a new query (`SELECT DISTINCT local_date FROM sessions
WHERE deleted_at IS NULL`). It includes abandoned, unlogged and crash-interrupted sessions:
coming back is coming back.

New `crates/core/src/focus.rs`: `pub fn context(db, now, tz) -> Result<FocusContext>`, with
`FocusContext { welcome_back: Option<WelcomeBack> }` for now.

**Tests** (`score.rs`): the current D14 cases re-expressed; window shorter than 12 weeks (`of`
counts from the first logged week); no data (`0 of 0`, no run line); current week unmet
(excluded from `of`), met (counted, extends the run); a miss in the middle (current run restarts,
longest kept); weeks starting on Sunday vs Monday over the same data (re-bucketing, as today);
targets set mid-history (the first-target pin in `set_target`, `mod.rs:212-228`, still holds);
a year boundary (week of 2026-12-28); a DST week (dates only, so must be identical: guards
against someone switching to instants). `welcome_back`: 6 empty days (no), 7 (yes), never any
session (no), a session today after a gap (yes, `returned`), an open session counts as activity.

### Shell, IPC, bindings

- `Scoreboard` binding: `streakWeeks` replaced by `weeks: WeeksOnTarget` and
  `welcomeBack: WelcomeBack | null`. New bindings `WeeksOnTarget.ts`, `WelcomeBack.ts`,
  `FocusContext.ts`.
- `commands.rs`: `focus_context` (read-only), registered in `lib.rs:124`. `api.ts`:
  `focusContext()`. Views reload it on the `sessions`, `review` and `plan` topics.

### React

- `ScoreboardView.tsx`: stat and run line; `data-testid` `weeks-on-target`, `run`,
  `welcome-back`.
- `src/lib/scoreboard.ts`: `runLine(w: WeeksOnTarget): string | null` (Vitest: zero run, run =
  longest, singular "1 week", nothing before the first met week).
- `Focus.tsx` loads `focusContext`; `StartForm` takes a `context` prop and renders its lines
  above the intention, muted, one line each. The welcome line is the first.
- `LogForm.tsx`, `WeekChart.tsx`, `ReviewView.tsx`: the copy above.

### e2e

- `m3-scoreboard.e2e.mjs:35,42`: `[data-testid=streak]` "3" → `weeks-on-target` "3" and "of 11"
  (the seed has 11 finished weeks; the current one is unmet), and `run` "Current run 3 weeks ·
  longest 3". After the target change, the same (past weeks not re-scored).
- New test in m3: seed one week three weeks ago only; the start form shows "Welcome back";
  the Scoreboard shows "Longest run 1 week" and no zero.
- `m2-sessions.e2e.mjs:114,130`: "Abandoned session" → the new heading; add an assertion on the
  "What got in the way?" label. `m5-rituals.e2e.mjs:124`: "short of the target" → "under the
  target".

### Export, docs, screenshots

No schema change, so nothing to export. **D36** "Scoreboard: weeks on target in the last 12"
supersedes D14's streak bullet (add "superseded by D36" to D14; the other D14 rules stay).
`guide.md:19,54`, `README.md:31`, `PLAN.md` M3 line, CHANGELOG ("The Scoreboard counts weeks on
target in the last 12 instead of a run that resets"). Regenerate `scoreboard.png`, `log.png`.

---

## #2 Honest numbers, and #3 planned vs actual (one PR)

### Behaviour and copy (proposed)

**#2, what was measured and what was typed:**

- Log form (`LogForm.tsx:39-47`): the line already says "The timer measured 62 min of focus".
  The field "Deep minutes to count" gets a hint once you change it: _"Timer: 62 min. You're
  counting 75."_ Nothing is blocked; D11's ceiling (full wall span) stays.
- The rating: legend "Quality of focus" → **"How focused did it feel?"**. The five words stay.
  Elsewhere `quality 5` → **"felt 5/5"** (`RecentSessions.tsx:24`, `ReviewView.tsx:186`).
- Recent sessions: when counted ≠ timer, `75 min counted · timer 62`; otherwise as today.
- Review, Sessions step: "12 sessions this week, 1 ended early, **3 with minutes adjusted from
  the timer**." Best and hardest keep their ranking (rating, then minutes; D17), with a
  sub-label "by how they felt, then length".

"Adjusted" means `logged_minutes ≠ floor(focused_ms / 60 000)`, the log form's own default
(`LogForm.tsx:17-19`). It is derived, so it also applies to sessions logged before this change.
Nothing stored is rewritten. Crash-interrupted sessions where you claimed the lost time show as
adjusted upward, which is accurate (D11).

**#3, planned vs actual:**

- Start form, after 5 or more qualifying sessions: _"Your last 10 sessions: planned 90 min,
  timer 68 min (medians)."_ Qualifying: ended, not deleted, started from the form
  (`plan_block_key IS NULL`), timer ≥ 1 min. Abandoned sessions count. Block-started sessions
  are left out because their planned length is what remained of the block
  (`planner/mod.rs:465-475`, Q7), not a planning estimate.
- Review, Hours step, under the chart: a per-day table, **"Deep time planned in the planner"
  vs "logged"**, and the totals: _"Planned 9 h · logged 6 h 15 min."_ Days with no plan show
  "–". Future days in the review week show the plan only. No colours for over or under.

### Core

New pure module `crates/core/src/sessions/history.rs`:

```rust
pub fn timer_minutes(s: &Session) -> Option<i64>;          // clock::whole_minutes(focused_ms)
pub fn adjustment(s: &Session) -> Option<i64>;             // counted − timer; None if unlogged
pub fn median(values: &mut [i64]) -> Option<i64>;          // even count: mean of middle two, rounded down
pub struct LengthHistory { pub count: u32, pub planned_median: i64, pub timer_median: i64 }
pub fn length_history(recent: &[Session], min: usize, last: usize) -> Option<LengthHistory>;
```

`planner` (read-only, no fill):

```rust
pub enum PlanVersion { First, Latest }
pub fn deep_minutes_by_day(conn: &Connection, from: NaiveDate, to: NaiveDate,
                           version: PlanVersion) -> Result<BTreeMap<NaiveDate, i64>>;
```

Wall-clock minutes (`end_min − start_min`) of `deep` blocks only (commitments, shallow, admin
and breaks excluded) in the chosen revision.

Services: `FocusContext.length_history: Option<LengthHistory>` (query: last 30 ended sessions
with `plan_block_key IS NULL`, newest first). `ReviewData` gains `adjusted: i64` and
`planned_by_day: Vec<Option<i64>>` aligned with `week.days`.

**Tests.** `history.rs`: unlogged (None), logged equal (0), up and down, focused_ms missing;
median odd, even, single, empty; 4 qualifying sessions (None), 5 (Some), 12 (only the last 10);
block-started excluded; abandoned included; deleted excluded; a 30-second mis-start excluded;
a crash-interrupted session (paused at last heartbeat, `sessions/mod.rs:171-178`) uses the timer
as stored. `deep_minutes_by_day`: no revisions (absent), a re-planned day (First vs Latest
differ), a split block counted once per half, a block after midnight (26:00), a DST-change
night (wall-clock minutes, documented), weekly rules not materialised for future days in the
range, soft-deleted blocks ignored. Review: `adjusted` counts only this week; `planned_by_day`
for a review week starting Sunday.

### Shell, IPC, bindings

No new command: `focus_context` and `review_load` carry the new fields. New bindings
`LengthHistory.ts`; `FocusContext.ts` and `ReviewData.ts` change.

### React

- `src/lib/session.ts`: `timerMinutes(s)`, `countedLine(s)` ("75 min counted · timer 62"). They
  mirror core's rounding: the log form already computes `measured` in React
  (`LogForm.tsx:17`). Vitest: rounding at 59 999 ms, unlogged, equal values.
- `src/lib/review.ts`: `plannedVsLogged(days, planned)` → rows and totals. Vitest: no plan at
  all, future days, totals in "h min".
- `LogForm.tsx`, `RecentSessions.tsx`, `StartForm.tsx` (one context line), `ReviewView.tsx`
  (Hours table, Sessions count, SessionCard).

### e2e

- `m2-sessions.e2e.mjs:87` "quality 5" → "felt 5/5". Add: log 0 minutes for a session the timer
  measured >0 and see "counted · timer" in Recent sessions.
- New test (m2 or a new `m15-honest-numbers.e2e.mjs`): seed 6 form sessions with planned 90 and
  focused 68, and 2 block sessions with planned 30. The start form shows "planned 90 min, timer
  68 min". Needs a `seedSessions` option for `planned_minutes`, `focused_ms` and
  `plan_block_key` (today it sets planned = focused = logged, `seed.mjs:22-47`).
- `m5-rituals.e2e.mjs`: seed a plan for Monday of the review week (`seedPlan`); the Hours step
  shows "Planned 2 h · logged 4 h 15 min". The Sessions step text gains "0 with minutes
  adjusted" only when non-zero (so no change to existing assertions).

### Export, docs, screenshots

No schema change. **D37** "Timer and counted minutes, planned and actual" (adjusted derived;
block-started sessions excluded; which plan revision). `guide.md` "Words the app uses": rows
for _Timer_ and _Counted minutes_; step 3 of "A typical day". CHANGELOG. Regenerate `log.png`
and `weekly-review.png` (it shows step 3; consider moving it to step 1 so the new table shows).
The demo seed (`screenshots.e2e.mjs:28-49`) has timer = counted everywhere; give two sessions
a different `focused_ms` so "adjusted" is visible.

---

## #4 The weekly review closes the loop

### Behaviour and copy (proposed)

- **Reflect step** (`ReviewView.tsx:87-110`): "What helped you go deep this week?" stays. "What
  will you change next week?" becomes a two-part line:
  _"Next week, **if** [ \_\_\_ ] **then** I'll [ \_\_\_ ]."_ Placeholder for the cue, from the
  urge peak (`distraction_pattern` by_hour, `review.rs:66-98`): _"it's around 14:00 and I
  want to check chat"_. It's a placeholder, never a pre-filled value. With no urges logged, a
  generic one: _"I sit down for the first deep block"_. A "Write it freely instead" link swaps
  in the old textarea (`to_change`), so the step never forces the format. Both parts optional.
- **Start form, during the week**: a collapsed line, _"This week: if it's around 14:00 and I
  want to check chat, then I'll close it and note the urge."_ Shown from the review's
  completion until the next review is completed, at most 14 days after the reviewed week began.
  Block-started sessions skip the form (Q7), so it also shows on the running-session screen,
  under the intention, while paused only.
- **Next review, top of the Reflect step**: _"Last week's plan: if …, then …. Did it happen?"_
  with **Yes / Partly / No** buttons (none selected; skipping is fine). Asked only if the
  previous review was completed and had a plan. The answer is saved with this week's review.
  History shows "Plan: if …, then … · happened: partly".

### Migration `0009_review_plan.sql`

```sql
ALTER TABLE weekly_reviews ADD COLUMN plan_if   TEXT NOT NULL DEFAULT '';
ALTER TABLE weekly_reviews ADD COLUMN plan_then TEXT NOT NULL DEFAULT '';
-- The answer to "did last week's plan happen?", given in this review. NULL: not asked or skipped.
ALTER TABLE weekly_reviews ADD COLUMN previous_plan_outcome TEXT
    CHECK (previous_plan_outcome IN ('yes', 'partly', 'no'));
```

Old rows stay valid (empty plan, NULL answer). The answer lives on the **new** review, so
completed reviews are never edited after the fact. Register in `db.rs:10-17`. Add a
`db.rs` test that a version-8 database with a review migrates and keeps `to_change` (pattern:
`plan_blocks_survive_the_commitment_kind_migration`, `db.rs:186`).

### Core

- `WeeklyReview` (`review.rs:16-27`) gains `plan_if`, `plan_then`,
  `previous_plan_outcome: Option<PlanOutcome>` (`sql_enum!`). `ReviewInput`
  (`review.rs:237-245`) gains the same with `#[serde(default)]`; `save` trims and writes them.
- Pure functions:

```rust
/// The plan to show this week: latest completed review with a plan, if today < week_start + 14
/// and no later review has been completed.
pub fn active_plan<'a>(reviews: &'a [WeeklyReview], today: NaiveDate) -> Option<&'a WeeklyReview>;
/// The plan to ask about: the latest completed review with a plan whose week began 1–13 days
/// before this review's week (tolerates a changed first day of the week).
pub fn previous_plan<'a>(reviews: &'a [WeeklyReview], week: NaiveDate) -> Option<&'a WeeklyReview>;
pub fn suggested_cue_hour(by_hour: &[i64]) -> Option<u8>;    // busiest hour; ties → earliest
```

- `ReviewData` gains `previous_plan: Option<WeeklyReview>` and `cue_hour: Option<u8>`;
  `FocusContext` gains `plan: Option<ActivePlan { plan_if, plan_then }>`.

**Tests**: no reviews; a draft only (ignored); a completed review with an empty plan (ignored);
active through the next week, gone after 14 days or after the next completion; skipped reviews
(no question three weeks later); the first day of the week changed between reviews; a review
on its week's first day (`review_week`, `review.rs:30-38`); ties and empty input for
`suggested_cue_hour`; old-style `to_change` rows keep showing in history. Transfer fixture
(`transfer.rs:209-221`) sets the new fields to non-default values so the round trip covers
them.

### Shell, IPC, bindings

`review_save` and `review_load` unchanged in shape; bindings `WeeklyReview.ts`,
`ReviewInput.ts`, `ReviewData.ts`, `FocusContext.ts`, new `PlanOutcome.ts`, `ActivePlan.ts`.

### React

- `src/lib/review.ts`: `planSentence(if, then)` ("If …, then I'll …"; only one part: that part
  alone; neither: null) and `cuePlaceholder(hour)`. Vitest for both.
- `ReviewView.tsx`: Reflect step inputs `input[name=planIf]`, `input[name=planThen]`, the free
  text toggle, the "Did it happen?" group (`role=radiogroup`), history line.
- `StartForm.tsx`, `RunningSession.tsx`: the plan line.

### e2e

`m5-rituals.e2e.mjs:138` types into `textarea[name=toChange]`: change to the two inputs. Extend the
review test: complete the review, move the fake clock a week on (`fake(at(...))`), relaunch,
check the start form shows "This week: if …", open the review and answer "Partly", then check
history. Add a case where the free-text toggle is used.

### Docs

**D38** "The weekly review's plan: if-then, shown back, asked about". `guide.md` "A typical
week" (Friday bullet). README row (`README.md:31`) "a reflection" → "a reflection and an if-then
plan for next week". CHANGELOG.

---

## #5 A "next step" line when you stop mid-work

### Behaviour and copy (proposed)

- **Pausing in the main window.** Space pauses at once, as today. The paused screen then
  shows one unfocused field under the intention: **"Where you stopped (optional)"**,
  placeholder _"Halfway through the proof of lemma 4; next, the base case."_ `N` focuses it,
  `Enter` saves, `Esc` leaves it, Space resumes when it isn't focused. Pauses from the
  hotkey, tray, CLI or mini window stay one keystroke. If the main window is open, the same
  field is simply there, and nothing pops up.
- **Resuming**: the note stays under the intention as _"You stopped at: …"_ until the next
  pause.
- **Mini window**: while paused with a note, the intention line shows the note instead
  (full text on hover); "Paused" stays. Running, nothing changes.
- **Ending**: the log form gets **"Where you stopped / what's next (optional)"**, prefilled
  from the last pause note. It's visible when the session was abandoned or ended before its
  planned length (decision O13). Otherwise an "Add a next step" link reveals it, so a full
  session's log stays as fast as today.
- **Next time**: the start form shows _"Last time (Tue): halfway through the proof; next, the
  base case."_ with **Continue this**, which fills the intention. It shows only when the most
  recent ended session has a next step and is at most 7 days old. A block-started session
  whose intention matches that session's (trimmed, case-insensitive) shows the same line on
  the running screen. That covers recurring blocks, whose copies share a title, without a join
  on `recurring_id`.
- **Shutdown**: above "Tomorrow", **"Left open today"** lists today's sessions with a next
  step (intention, then the step), read-only, with a link to tomorrow's plan. Nothing to tick
  (decision O15). Hidden when empty.

### Migration `0010_next_step.sql`

```sql
ALTER TABLE sessions       ADD COLUMN next_step TEXT NOT NULL DEFAULT '';
ALTER TABLE session_pauses ADD COLUMN next_step TEXT NOT NULL DEFAULT '';
```

Old exports import (missing columns take their defaults, `bulk.rs:58-59`). `seed.mjs` lists
its columns explicitly, so it keeps working.

### Core

- `Session` (`sessions/mod.rs:26-51`) and `Pause` (`:53-60`) gain `next_step: String`; the two
  literals (`start`, `pause_at`) set `""`.
- `SessionLog` (`:85-93`) gains `#[serde(default)] next_step: String`. `log` writes it, trimmed,
  at most 280 characters (an error otherwise). Six test literals need the field.
- `pub fn set_pause_note(db, text, now) -> Result<OpenSession>`: writes the open pause row.
  Refused if nothing is open or the session isn't paused. A crash-recovered pause
  (`reconcile`, `:171-178`) is a normal pause row, so a note can be added after restart.
- `OpenSession` (`:99-104`) gains `pause_note: Option<String>`, the latest non-empty pause note
  of this session (one query in `view`, which runs on every tick; it uses the existing pauses
  index).
- Pure, in `sessions/history.rs`: `pick_up(recent: &[Session], today) -> Option<PickUp>` and
  `open_loops(today_sessions: &[Session]) -> Vec<OpenLoop>`. `ShutdownState`
  (`shutdown.rs:60-72`) gains `open_loops`, `FocusContext` gains `pick_up`.

**Tests**: note on a running session (refused), on a paused one, overwritten, empty clears;
`pause_note` after resume and a second pause without a note (keeps the latest non-empty);
an interrupted session's recovered pause; the log's next step trimmed, too long refused;
`pick_up` at 7 vs 8 days, superseded by a later session without a step, abandoned included,
deleted excluded; `open_loops` only today's `local_date` (past midnight before
`day_start_hour` is still today). Transfer fixture: a pause note and a session next step.

### Shell, IPC, bindings

`session_pause_note(text)` → `touched("sessions")`, so the mini window and the tray-driven
main window refresh. Bindings: `Session.ts`, `Pause.ts`, `SessionLog.ts`, `OpenSession.ts`,
`ShutdownState.ts`, `FocusContext.ts`, new `PickUp.ts`, `OpenLoop.ts`. The tray and CLI don't
change.

### React

- `RunningSession.tsx:43-61`: the `N` key; the paused field (`input[name=pauseNote]`); "You
  stopped at" line. `KeyboardHelp.tsx:18-21`: "N: Note where you stopped (while paused)".
  The planner's `N` is per-screen, so they don't clash.
- `LogForm.tsx`: `textarea[name=nextStep]`, prefilled from `pause_note` (the ended session's
  last pause note comes from `EndedSession`; add `pause_note` there too).
- `StartForm.tsx`: the pick-up line and "Continue this". `ShutdownView.tsx`: "Left open today"
  (`data-testid=open-loops`). `Mini.tsx:57-63`: the note while paused.
- `src/lib/session.ts`: `showsNextStep(ended): boolean` (abandoned or timer < planned). Vitest.

### e2e

- `m2-sessions.e2e.mjs`: after the Space pause (`:59-66`), type a note with `N`, resume via
  the X11 shortcut and see "You stopped at"; end early and see the log field prefilled; save;
  the start form shows "Last time" and "Continue this" fills the intention.
- `m9-mini.e2e.mjs:37`: with a note, the paused mini shows it; without, as today.
- `m5-rituals.e2e.mjs`: seed a session today with `next_step`; Shutdown lists it.
- `m7-data.e2e.mjs:94`: only if it asserts the session keys list (it checks the dialog title).

### Docs

**D39** "Where you stopped: pause notes and next steps". `guide.md` steps 2–3 and 5 of "A
typical day"; a "Next step" row in "Words the app uses". README features row for Focus.
CHANGELOG. Seed a next step in `screenshots.e2e.mjs` so `shutdown.png` shows the list.

---

## Stages

Each stage is one PR of small commits, each passing `make check`. Sizes exclude generated
bindings and screenshots.

### Stage 1: forgiving Scoreboard (#1), ~550 lines

1. core: `weeks_on_target`, `welcome_back`, `RunRules` with tests (~250)
2. core: `Scoreboard.weeks`, `welcome_back`, `session_days`; `focus::context`; bindings.
   `streak_weeks` kept so the UI still compiles (~80)
3. shell: `focus_context` command, `api.focusContext` (~30)
4. UI: Scoreboard stat and run line, welcome lines, `runLine` + Vitest; drop `streak_weeks`
   and `week_streak` from core; m3 updated in the same commit (~150)
5. UI copy: "What got in the way?", "Session ended early", "under the target", "not logged, so
   not counted"; m2 and m5 assertions updated (~30)
6. e2e: the welcome-back test in m3 (~40)
7. docs: D36 (and the D14 note), guide, README, PLAN, PROGRESS, CHANGELOG, screenshots (~50)

### Stage 2: honest numbers and planned vs actual (#2 + #3), ~750 lines

1. core: `sessions/history.rs` (timer, adjustment, median, length history) + tests (~220)
2. core: `planner::deep_minutes_by_day` + tests (~140)
3. core: `ReviewData.adjusted`, `planned_by_day`; `FocusContext.length_history`; bindings (~70)
4. UI #2: log form hint and rating copy, "counted · timer", "felt n/5"; `session.ts` helpers +
   Vitest; m2 updated (~120)
5. UI #3: start form line; review Hours table and Sessions count; `review.ts` helper + Vitest (~130)
6. e2e: `seedSessions` options; planned-vs-timer test; m5 planned table (~80)
7. docs: D37, guide, CHANGELOG, demo seed, screenshots (~50)

Could split into two PRs (#2, then #3) if review load matters. They share the log and review
screens and the demo data, so one PR avoids touching them twice.

### Stage 3: the review's if-then plan (#4), ~650 lines

1. migration `0009_review_plan.sql`, entity and input fields, `PlanOutcome`, migration test,
   transfer fixture (~110)
2. core: `active_plan`, `previous_plan`, `suggested_cue_hour` + tests (~170)
3. core: `ReviewData`, `FocusContext` fields; `save` writes the new columns; bindings (~70)
4. UI: Reflect step (if/then, free-text toggle, "Did it happen?"), history; `review.ts` +
   Vitest; m5 `toChange` typing updated (~170)
5. UI: plan line on the start form and the paused screen (~40)
6. e2e: the next-week review in m5 (~60)
7. docs: D38, guide, README, CHANGELOG (~30)

### Stage 4: where you stopped (#5), ~850 lines

1. migration `0010_next_step.sql`, entity fields, transfer fixture (~50)
2. core: `set_pause_note`, `SessionLog.next_step`, `OpenSession`/`EndedSession.pause_note` +
   tests (~200)
3. core: `pick_up`, `open_loops`, `ShutdownState`/`FocusContext` fields + tests (~160)
4. shell: `session_pause_note` (~20)
5. UI: paused field, `N`, "You stopped at", keyboard help (~110)
6. UI: log form field, `showsNextStep` + Vitest (~70)
7. UI: start form pick-up, shutdown "Left open today", mini note (~110)
8. e2e: m2, m9, m5 (~100)
9. docs: D39, guide, README, CHANGELOG, screenshots (~40)

**Order.** Stage 1 first: it has the strongest case (removes a known harm) and no schema
change. It also adds `focus_context`, which stages 2–4 extend. Stage 2 next: no migration, and
it's the most useful data for the owner's own planning. Stages 3 and 4 each bump the schema;
they're independent and could swap if the owner wants #5 sooner. Release them in one version
if possible, so a single release carries both migrations (an export from it won't load in older
versions, which is already the rule, D19).

**D numbers** are given at merge time: the cross-platform stages may use D36 first.

---

## Owner decisions

| #   | Decision                                 | Options                                                                                                                    | Recommendation                                                                                                                                                               |
| --- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1  | Repair a missed week?                    | (a) no; (b) a short week counts if the next week makes up the shortfall                                                    | **(a)** for now. The headline is already forgiving and the heatmap stays exact. Repair changes a past week's status a week later, which is harder to explain. Built in, off. |
| O2  | Reserve weeks?                           | (a) none; (b) one automatic "rest week" per 8 weeks neither breaks nor extends the run; (c) declared ahead (needs storage) | **(a)**, revisit after a term of use. (b) is cheap if the run line still stings.                                                                                             |
| O3  | Headline wording                         | "Weeks on target, last 12: 3 of 11" / "3 of the last 11 weeks on target"                                                   | the first (stat label + value)                                                                                                                                               |
| O4  | Abandoned-session wording                | keep "Abandoned session"; "Session ended early"; also rename the button                                                    | heading **"Session ended early"**, button "Abandon" and key `A` kept                                                                                                         |
| O5  | Welcome-back sentence and gap            | "Welcome back. Your earlier weeks stay in your record." / "Welcome back." alone; gap 7 days / 2 planned deep days missed   | the full sentence; **7 empty days** (planned-day gaps need #3's planner query and miss unplanned users)                                                                      |
| O6  | Planned-vs-timer threshold               | show after 5 / 10 sessions; over the last 10 / 20                                                                          | **5, last 10** (as the synthesis)                                                                                                                                            |
| O7  | Which plan is "planned" in the review    | first revision; latest revision                                                                                            | **first revision**: it's the morning plan whenever you re-planned. Without a re-plan both are the same in-place-edited plan                                                  |
| O8  | Count abandoned sessions in the medians? | yes / no                                                                                                                   | **yes**: they are part of how long sessions really go                                                                                                                        |
| O9  | Rating wording                           | "How focused did it feel?" + "felt 4/5"; keep "Quality of focus"                                                           | the first                                                                                                                                                                    |
| O10 | If-then storage                          | two columns (`plan_if`, `plan_then`); one text in `to_change`                                                              | **two columns**: no parsing, and old free text stays as it was                                                                                                               |
| O11 | "Did it happen?" answers                 | yes/partly/no; yes/no; a 1–5 scale                                                                                         | **yes / partly / no**, skippable                                                                                                                                             |
| O12 | Where the question goes                  | top of Reflect; a new first step                                                                                           | **top of Reflect**: no new step                                                                                                                                              |
| O13 | Next-step field on ending                | always; only when ended early or abandoned (link otherwise); never on end                                                  | **when ended early or abandoned**, link otherwise                                                                                                                            |
| O14 | Pause note on every pause?               | shown (unfocused) on every main-window pause; only after a pause longer than N min; never                                  | **every main-window pause, never focused or required**                                                                                                                       |
| O15 | Open loops at shutdown                   | read-only list; tick to close (needs a column)                                                                             | **read-only**                                                                                                                                                                |
| O16 | Mini window while paused                 | note replaces intention; unchanged                                                                                         | **note replaces intention** (one line, hover for all)                                                                                                                        |

## Risks and open questions

- **Losing the streak may feel like losing something.** For an owner who has a long run today
  the run is still shown as "current run", so nothing visible is lost unless it's 0.
- **A derived "adjusted" flag applies to past logs.** That changes what old sessions look
  like, though not what's stored. Owner may prefer it only from the change on, which would
  need a column (a `logged_from_timer` flag). Not recommended.
- **The start form fills up.** Welcome back, planned vs timer, this week's plan and "Last
  time" could all show at once. Order them (pick-up, plan, timer, welcome) and cap at three
  lines, the rest behind "More". Each line is muted and one line long.
- **The owner rarely sees the planned-vs-timer line** if most sessions start from blocks (Q7).
  The weekly review's per-day table covers block planning. A per-block comparison in the
  planner panel is a possible follow-up.
- **Cross-platform.** All of it is core logic plus React. Nothing is Linux-only. The mini
  window's note is text only (no new window behaviour); macOS focus caveats (D34) unchanged.
- **e2e timing.** The next-week review test relies on `BOLLINGEN_FAKE_NOW` across two launches,
  as m5 already does.
- **Copy and the myths.** No copy here mentions 90 minutes, four hours, willpower or
  "23 minutes". The 90-minute preset stays a preset (Q3).
- **Open:** should the welcome line also appear in the mini window or tray? Recommended no:
  they stay one-glance.

---

## Tier 2 outline

**#6 Do Not Disturb during sessions (M).** An optional setting, off by default (and so off for
existing databases). It turns on the desktop's own do-not-disturb at session start and restores
the previous state at the end, with the same crash-safety as the blocker lease (remember the
prior state in the data folder and restore it on startup). Per desktop: GNOME
(`org.gnome.desktop.notifications show-banners`), KDE (the notifications D-Bus inhibit), mako
(`makoctl mode`) and dunst (`dunstctl set-paused`) on Hyprland/Sway; macOS and Windows have no
clean API, so the setting is hidden there (D32). Decide first: whether a pause lifts it (Q11
says blocking doesn't), and whether to support desktops beyond GNOME, KDE and the owner's own.
Independent of Tier 1.

**#7 A cue for the first deep block (M).** One optional sentence, "My first deep block starts
after ___", stored as a setting (no migration), shown on the timeline above the first deep block
and in shutdown's preview of tomorrow. Shares the start-form context strip and wording style with
#4. Decide first: free text only, or optionally tied to a time window ("after coffee, by 09:30").
Depends on nothing; best after #4 so if-then wording is consistent.

**#8 Friction to leave (S–M).** Abandoning early, or turning blocking off mid-session, shows a
~10-second calm screen with the intention and two equal buttons, "Back to work" / "End
anyway". Blocklist edits during a session apply from the next session and appear in the
review. Must not apply to the tray, hotkey or CLI end paths beyond what D17 already does, or it
breaks Q4/Q7. Decide first: the reports disagree (04 for a delay, 02 against). The middle
option is the delay with equal buttons; the alternative is #1's optional "What got in the way?"
alone. Depends on #1's wording.

**#9 Learn from your own record (M).** After ≥ 20 sessions over ≥ 3 weeks, the review shows
rating and urges by start hour and by length, and when urges come within a session, with counts
per cell and "your impression" wording. The start form can offer "your usual length". Builds on
#2's wording and on `sessions/history.rs` from #3 (medians, timer minutes). Decide first:
thresholds, and whether "usual length" may pre-fill the length (that changes a default for
existing users, so: only as a suggestion button).

**#10 Daily and seasonal scale (S / M–L).** Small part: a workday-end line on the planner
(a setting) and "deep planned today" beside the timeline, with one gentle line only above your
own best logged day (reuses #3's planner query). Large part: a term above the week (1–3
named projects, a fresh-start boundary on the heatmap, a lighter target), which needs a table
and touches the Scoreboard again. Decide first: whether terms are worth a table at all, or
whether goals with dates (the existing goal history) already serve.

**#11 A capture key (S–M).** One key during a session saves a short note without leaving it;
notes come back at shutdown next to #5's "Left open today". It does mean typing a few words, so
it revisits Q4: `D` stays a pure tally, and the capture gets its own key and a tiny input in the
main window (the mini window can't take focus, D22). Over the CLI, `bollingen --capture "text"`
for compositor bindings. Decide first: whether capture is in scope at all (the synthesis warns
against a task inbox). Depends on #5 (shares the shutdown list and probably the `next_step`
style of storage, in a new `captures` table).
