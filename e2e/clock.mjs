// The clock the tests and the app share: a fixed day (e2e/run.sh sets it and TZ), which advances.
// So nothing depends on the day, the hour or the place a test runs in.

export const DAY = 86_400_000;
const START = Number(process.env.BOLLINGEN_FAKE_NOW);
if (!START) throw new Error("BOLLINGEN_FAKE_NOW is not set: run the tests with e2e/run.sh");
const OFFSET = START - Date.now();

/** Epoch ms now, for the app and the tests alike. */
export const now = () => Date.now() + OFFSET;

export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The app's "today" as UTC midnight: the local date, with the day starting at 04:00. */
export function appToday() {
  const d = new Date(now() - 4 * 3_600_000);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Local h:m on the app's day `offset` days from today, as epoch ms. */
export function at(offset, h, m = 0) {
  const d = new Date(appToday() + offset * DAY);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m).getTime();
}

/** Monday of the week containing `dayMs` (UTC midnight). */
export const monday = (dayMs) => dayMs - ((new Date(dayMs).getUTCDay() + 6) % 7) * DAY;

/** The environment that starts the app's clock at `ms` instead. */
export const startingAt = (ms) => ({ BOLLINGEN_FAKE_NOW: String(ms) });
