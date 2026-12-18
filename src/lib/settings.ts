/** Equal as data (settings and their parts are plain JSON values). */
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The fields of `after` that differ from `before`: what a form sends, so it never writes
 * back fields another screen changed meanwhile (plan 2.10). */
export function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!sameValue(before[key], after[key])) out[key] = after[key];
  }
  return out;
}
