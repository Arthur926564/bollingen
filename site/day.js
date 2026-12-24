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
