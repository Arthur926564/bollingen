# Phase 4 plan: frontend quality

Working plan for phase 4 of `a-plus-plan.md` (items 4.1–4.10), written against `main` at
`c5a1c90` (phases 1–3 merged). Branch: `quality/4-frontend`. The decision record at the end is
D43.

Owner answers, 2026-12-24: keep unsaved drafts in memory (Q7), an 8 s undo for deleting a
block (Q8), "urge" everywhere in visible text (Q9), phases 4–7 (Q13).

**Reviewed 2026-12-24** by a reviewer agent, verdict "ready with changes". This version folds
in its twelve findings: undo goes through the planner's save queue (4.2), light tokens on any
element (4.8), shortcuts ask whether a dialog is open instead of the dialog stopping keys
(4.3), drafts cleared only if unchanged (4.1), what each key matches (4.4), the colour changes
(4.7), links to a rule or event that is gone (4.2), no timer in `useChanged` (4.9), the e2e
proofs, and the open flags of folded editors (4.1).

## Order

| Step | Item     | Why here                                                              |
| ---- | -------- | --------------------------------------------------------------------- |
| 1    | 4.5      | Shared helpers first: every later step uses them.                     |
| 2    | 4.9      | The query hook, before the drafts and tests that lean on it.          |
| 3    | 4.4, 4.3 | One shortcut table, then the help dialog that reads it.               |
| 4    | 4.2      | Undo: core, command, then the planner and the review (needs Ctrl+Z).  |
| 5    | 4.1      | Drafts.                                                               |
| 6    | 4.6      | Copy, once the components have settled.                               |
| 7    | 4.8, 4.7 | One dark palette, then contrast computed from it, then `axe` in e2e.  |
| 8    | 4.10     | A test per view, on the final behaviour (hook tests land with steps). |

## 4.5 Shared helpers

- `src/lib/dates.ts` holds every calendar helper: `parseDate`, `shortDate`, `longDate`,
  `weekdayShort`, `isoWeekday`, `addDays`, and one list each of weekday and month names.
  Gone: the lists in `PlanView`, `BlockingView`, `scoreboard.ts` and `recurring.ts`, and
  `shiftDate`.
- `useRun()` returns `{ error, setError, run }`: `run(promise)` clears the error on success
  and shows it on failure. It replaces five hand-written copies.
- `Status` and `StatusNote` (saved / failed, `role="status"`) replace four copies;
  `LinkButton` replaces the underlined text buttons; `errorMessage` replaces the three
  `String((e as Error).message ?? e)`.

## 4.9 Queries

- `useQuery(load, ...args)`: calls `load(...args)`, and again when an argument changes. An
  answer to older arguments is dropped.
- A reload asked for while one is running runs once more after it, however many were asked:
  a write that names several topics costs a view at most two reads.
- `usePlan` keeps its own state, but gets the same guard: an answer about a day you left is
  dropped, and a save that ends after you changed day reloads the day on screen.
- `useShutdown` becomes a `useQuery` with a timer. `setData` goes.

## 4.4 One shortcut table

`src/lib/shortcuts.ts` lists every shortcut by scope: its keys, what the help shows, its
label. `useShortcuts(scope, handlers)` binds one listener and looks the key up in the table;
`handlers` is a `Record` of that scope's ids, so `tsc` refuses a key with no row and a row with
no handler. A handler that returns `false` leaves the key to the browser.

- Keys match by letter whatever the case; Alt must be up except for symbols (`[` needs Option
  on some Mac layouts); Shift is ignored unless the row asks for it. Digits stay with
  `viewForKey`, which goes by position (AZERTY). `Ctrl Z` in a text field stays the field's.
- Ctrl Enter is a scope of its own, matched by the same table from the forms' `onKeyDown`.
- eslint forbids `addEventListener("keydown")` outside `src/lib`. Not in the table: Enter and
  Esc inside a single field (a block's title and times, the pause note).
- The help dialog and the planner panel render the table. The help gains Enter and Delete.

## 4.3 Help as a modal

`<dialog>` with `showModal()`: focus moves in, the page behind is inert, closing restores
focus. Shortcuts are ignored while a `dialog[open]` exists, except the dialog's own (Esc, `?`).
A Close button. The backdrop has a literal colour (older WebKit's `::backdrop` inherits no
variables). e2e: Space with the help open doesn't pause.

## 4.2 Undo

- Core: `repo::restore` clears `deleted_at` (still no hard delete), and
  `planner::restore_block(date, block_id)` restores, then checks in the same transaction: the
  day isn't past, the block's revision is still the day's latest, it doesn't overlap what took
  its place, and it isn't before the re-plan point. Otherwise nothing changes and the message
  says why. A block that is already back is fine. Restoring the row, not adding a copy, keeps
  its weekly rule, its timetable event and its sessions.
  The whole day goes through the same checks as a save, so commitments may still overlap. A
  link to a rule or event that no longer gives this day a copy is dropped.
- Command `plan_restore_block`.
- UI: after a delete, a note with Undo for 8 s (`Ctrl Z` too), in the planner and in the
  review's planning step. In the planner it goes through `usePlan`'s queue, because each save
  sends the whole day: the block returns to the screen at once, the restore runs before any
  later save, and a delete still waiting to be saved is replaced. A block not saved yet is
  added again instead. The note goes on a change of day or revision, and on a re-plan.
- Not covered: "Delete this and later", a labelled choice that changes the rule.
- e2e m4: delete, undo, edit; the block stays.

## 4.1 Drafts

- `src/lib/drafts.ts`: `useDraft(key, initial)`, a `useState` whose value outlives the
  component, in a module-level map (memory only; gone when the app closes). Clearing forgets
  the kept copy, never what is on screen, and only if it still is what was saved. An import
  clears all.
- The start form (only the fields you changed, so a new default length still applies), the log
  form (per session), the weekly review (per week, with its step), the goal and the checklist
  editor (with whether they are open).
- The review also saves itself when you leave the page, if it changed and its target is a
  valid number.
- A field that saves when you leave it (a block's title) is left before a screen switch.
- Not the Settings and Blocking forms: a changed switch that isn't in force, shown later as if
  it were, misleads more than it helps.
- e2e m2: type in the log, press Alt 2, then 1; the text is still there.

## 4.6 Copy

"Urge" for the tally in the tray menu, Settings, the Wayland command list, the log form, the
review step and the README; stored names, exports and `--distraction` keep theirs. "Internet
windows" keeps "online distractions": that isn't the tally. "Delete" for blocks in the review.
Cancel on the target editor.

## 4.8 Styling

- The dark palette is written once: `theme.ts` resolves "system" to light or dark (and follows
  the system), so CSS has one rule per palette: `:root, [data-theme="light"]` and
  `[data-theme="dark"]`. The choice is cached, not its result. Not CSS `light-dark()`: macOS 13.3, our
  minimum, lacks it.
- The Settings swatches set `data-theme` on themselves and read the tokens.
- Unused tokens go. Fonts: latin and latin-ext woff2 only (own `@font-face` rules).

## 4.7 Contrast and ARIA

- No opacity on text: the sidebar during a session, locked blocks, block times, the paused
  timer, future days and placeholders use tokens instead. `shallow`, `rest` and `admin` get
  darker in the dark and session palettes, where `ink` on them is 3.5 to 4.4:1.
- A Vitest reads the tokens from `index.css` and computes the ratios of the pairs in use, in
  each theme.
- `aria-selected` on the timeline's blocks becomes `aria-current`, valid without a role, and a
  locked block says so with `data-locked` (e2e m4 reads both).
- `e2e/m15-a11y`: `axe-core` (dev dependency) on every screen, light, dark and in a session,
  with the help open, and on the calm screen and the mini window: no serious or critical
  violation.

## 4.10 Component tests

One fake `api` helper shared by the tests. Focus from start to pause note to end to log, the
review's steps, the planner's keys, the Blocking schedule, and at least one test for each other
view. `*.test.ts` runs in Node and `*.test.tsx` in jsdom.

## Finish

D43, CHANGELOG, PROGRESS, guide; `make check`, `make cross`, full `make e2e`; a fresh reviewer
agent, and another after more than three fixes; push and PR. Merging stays the owner's.
