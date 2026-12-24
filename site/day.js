// The arithmetic behind the page's two pictures of a day. Minutes, counted from its start.
export const DAY = 480;
export const LOST = 60;
export const STEP = 15;

/** The free stretches between busy ones: `[[start, end], …]` in, the same out. */
export function gaps(busy) {
  const free = [];
  let at = 0;
  for (const [start, end] of [...busy].sort((a, b) => a[0] - b[0])) {
    if (start > at) free.push([at, start]);
    at = Math.max(at, end);
  }
  if (at < DAY) free.push([at, DAY]);
  return free;
}

/** Where whole sessions of `need` minutes start, filling each free stretch from its beginning. */
export function sessions(free, need) {
  return free.flatMap(([start, end]) =>
    // Thirds of an hour don't add up exactly.
    Array.from({ length: Math.floor((end - start + 1e-6) / need) }, (_, i) => start + i * need),
  );
}

/** The lost hour in `n` equal pieces, evenly spread over the day. */
export function spread(n) {
  const free = (DAY - LOST) / (n + 1);
  const piece = LOST / n;
  return Array.from({ length: n }, (_, k) => {
    const start = free * (k + 1) + piece * k;
    return [start, start + piece];
  });
}

/**
 * The line of one day, for drawing: for each free stretch, how long it lasts (its depth), how
 * many whole sessions fit, and how little is missing for one more when it is a near miss.
 */
export function dives(busy, need) {
  return gaps(busy)
    .filter(([start, end]) => end - start > 0.5)
    .map(([start, end]) => {
      const depth = end - start;
      const fits = Math.floor((depth + 1e-6) / need);
      const short = Math.round(need - depth);
      return { start, end, depth, fits, short: fits === 0 && short <= 10 ? short : 0 };
    });
}

/** How many sessions fit around `meetings` (`{ start, length }`). */
export const room = (meetings, need) =>
  sessions(gaps(meetings.map((m) => [m.start, m.start + m.length])), need).length;

/** Whether meeting `i` can begin at `start`: inside the day, on top of no other. */
export function canMove(meetings, i, start) {
  const { length } = meetings[i];
  if (start < 0 || start + length > DAY) return false;
  return meetings.every(
    (o, j) => j === i || start >= o.start + o.length || o.start >= start + length,
  );
}

/** Where a key press takes meeting `i`: the next free place that way, past others if need be. */
export function nextPlace(meetings, i, by) {
  let start = meetings[i].start + by;
  while (start >= 0 && start < DAY && !canMove(meetings, i, start)) start += by;
  return canMove(meetings, i, start) ? start : meetings[i].start;
}

/** The one move that makes room for most sessions, the shortest if several do; none if no move helps. */
export function bestMove(meetings, need) {
  let best;
  let most = room(meetings, need);
  meetings.forEach((m, i) => {
    if (m.fixed) return;
    for (let start = 0; start <= DAY - m.length; start += STEP) {
      if (!canMove(meetings, i, start)) continue;
      const count = room(meetings.with(i, { ...m, start }), need);
      const by = Math.abs(start - m.start);
      if (count > most || (best && count === most && by < best.by)) {
        most = count;
        best = { i, start, count, by };
      }
    }
  });
  return best;
}

export const clock = (min) =>
  `${9 + Math.floor(min / 60)}:${String(Math.round(min) % 60).padStart(2, "0")}`;

export function length(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
}

const WORDS = "no one two three four five six seven eight nine ten eleven twelve thirteen".split(
  " ",
);
export const word = (n) => WORDS[n] ?? String(n);
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const count = (n, need) => `${word(n)} session${n === 1 ? "" : "s"} of ${length(need)}`;
const fit = (n) => (n === 1 ? "fits" : "fit");

/** What the page says about the day as it stands. */
export function daySays(meetings, need) {
  const n = room(meetings, need);
  const free = gaps(meetings.map((m) => [m.start, m.start + m.length]));
  const longest = Math.max(...free.map(([a, b]) => b - a));
  return `${capital(count(n, need))} ${fit(n)}. The longest free stretch is ${length(longest)}.`;
}

/** What it says after "Find the best move". */
export function moveSays(meetings, move, need) {
  if (!move) return `No single move makes room for another session of ${length(need)}.`;
  const m = meetings[move.i];
  return `${m.name} moves from ${clock(m.start)} to ${clock(move.start)}, and ${count(move.count, need)} ${fit(move.count)}. Nothing got shorter.`;
}

export const SAMPLE = [
  { name: "Stand-up", start: 60, length: 30 },
  { name: "Client call", start: 165, length: 45 },
  { name: "Lunch", start: 225, length: 45, fixed: true },
  { name: "1:1", start: 330, length: 30 },
];

/** The opening film: five pieces of work fill the day, then four interruptions of 15 minutes. */
export const WORK = 90;
export const FILM = {
  work: ["Essay", "Report", "Study", "Design", "Reading"],
  names: ["Quick question", "Chat message", "Phone call", "Got a minute?"],
  /** Where the work starts in an untouched day. */
  full: sessions([[0, DAY]], WORK),
  apart: spread(4).map(([start]) => start),
  together: [180, 195, 210, 225],
  /** Where the work goes around them when they come together. */
  around: sessions(gaps([[180, 180 + LOST]]), WORK),
};

/** Which pieces of work an interruption of 15 minutes at `start` lands on. */
export const hits = (start) =>
  FILM.full.flatMap((s, i) => (start < s + WORK && s < start + LOST / 4 ? [i] : []));
