// "Move the meetings, not the work" (D52): the one move that makes room for a long block.
import type { Draft } from "../bindings/Draft";
import { LONGEST_FILL, STEP, duration, freeStretches, type Bounds } from "./timeline";

export interface Move {
  block: Draft;
  /** Where it would start. */
  to: number;
  /** The free stretch this makes, with room for one more block of `LONGEST_FILL` than before. */
  frees: Bounds;
}

const fits = (s: Bounds) => Math.floor((s.end - s.start) / LONGEST_FILL);
const room = (free: Bounds[]) => free.reduce((n, s) => n + fits(s), 0);

/**
 * Whether the app may suggest moving `b`. Never the work itself or a break, nor what isn't yours
 * to move: an event from an imported calendar, or a commitment that comes back every week.
 */
export const mayMove = (b: Draft) =>
  !b.eventId &&
  (b.kind === "shallow" || b.kind === "admin" || (b.kind === "commitment" && !b.recurringId));

/**
 * The move of one block that makes room for most long blocks, the shortest if several do; none if
 * no move helps. It keeps the block's length, touches no other block, and stays within the
 * day as planned (from `now` on, if it is today), so the day never gets longer.
 */
export function suggestMove(
  blocks: Draft[],
  now: number | null,
  stays: (b: Draft) => boolean,
): Move | undefined {
  const before = freeStretches(blocks, now);
  const last = Math.max(...blocks.map((b) => b.endMin));
  const first = Math.max(
    Math.min(...blocks.map((b) => b.startMin)),
    now === null ? 0 : Math.ceil(now / STEP) * STEP,
  );
  let most = room(before);
  let least = Infinity;
  let best: Move | undefined;
  for (const block of blocks) {
    if (!mayMove(block) || stays(block) || (now !== null && block.startMin <= now)) continue;
    const length = duration(block);
    const others = blocks.filter((b) => b !== block);
    // Every quarter of an hour, and right against each other block.
    const starts = new Set(others.flatMap((o) => [o.endMin, o.startMin - length]));
    for (let at = Math.ceil(first / STEP) * STEP; at <= last - length; at += STEP) starts.add(at);
    for (const to of [...starts].sort((a, b) => a - b)) {
      if (to < first || to + length > last) continue;
      if (others.some((o) => to < o.endMin && o.startMin < to + length)) continue;
      const after = freeStretches(
        [...others, { ...block, startMin: to, endMin: to + length }],
        now,
      );
      const count = room(after);
      const by = Math.abs(to - block.startMin);
      if (count < most || (count === most && (!best || by >= least))) continue;
      const frees = gained(before, after);
      if (!frees) continue;
      most = count;
      least = by;
      best = { block, to, frees };
    }
  }
  return best;
}

/** The stretch of `after` that has more room than the stretches of `before` it covers. */
function gained(before: Bounds[], after: Bounds[]): Bounds | undefined {
  const gain = (s: Bounds) =>
    fits(s) - room(before.filter((b) => b.start < s.end && s.start < b.end));
  return after.find((s) => gain(s) > 0);
}
