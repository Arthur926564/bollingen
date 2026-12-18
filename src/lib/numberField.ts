export interface NumberRules {
  min?: number;
  max?: number;
  /** Values allowed: `min` (or 0) plus a whole number of steps. Default 1, as in HTML. */
  step?: number;
}

/**
 * The number a field's text stands for, or undefined while it isn't one the field accepts
 * (empty, half typed, out of range, off step): the same rules the browser checks on submit,
 * so a form never sends a value other than the one on screen (plan 2.9).
 */
export function parseNumberField(text: string, rules: NumberRules = {}): number | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return undefined;
  if (rules.min !== undefined && n < rules.min) return undefined;
  if (rules.max !== undefined && n > rules.max) return undefined;
  const step = rules.step ?? 1;
  const steps = (n - (rules.min ?? 0)) / step;
  if (Math.abs(steps - Math.round(steps)) > 1e-9) return undefined;
  return n;
}

/** What the field should say about its text, for the line under it and its tooltip. */
export function numberProblem(text: string, rules: NumberRules = {}): string | undefined {
  if (parseNumberField(text, rules) !== undefined) return undefined;
  const n = Number(text.trim());
  if (text.trim() === "" || !Number.isFinite(n)) return "Enter a number.";
  if (rules.min !== undefined && n < rules.min) return `At least ${rules.min}.`;
  if (rules.max !== undefined && n > rules.max) return `At most ${rules.max}.`;
  const step = rules.step ?? 1;
  return step === 1 ? "A whole number." : `In steps of ${step}.`;
}
