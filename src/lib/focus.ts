import type { FocusContext } from "../bindings/FocusContext";
import type { LengthHistory } from "../bindings/LengthHistory";
import type { PickUp } from "../bindings/PickUp";
import { planSentence } from "./review";
import { shortDate, WELCOME_BACK } from "./scoreboard";
import { formatMinutes } from "./session";

export interface ContextLine {
  key: string;
  text: string;
  /** "Continue this": fills the start form. */
  fill?: { intention: string };
}

/** At most this many lines above the start form, so it stays a form. */
export const MAX_CONTEXT_LINES = 3;

/** The quiet lines shown above the start form, most useful first. */
export function contextLines(ctx: FocusContext | undefined): ContextLine[] {
  if (!ctx) return [];
  const lines: ContextLine[] = [];
  if (ctx.pickUp) {
    lines.push({
      key: "pick-up",
      text: pickUpLine(ctx.pickUp),
      fill: { intention: ctx.pickUp.intention },
    });
  }
  const plan = ctx.plan && planSentence(ctx.plan.planIf, ctx.plan.planThen);
  if (plan) lines.push({ key: "plan", text: `This week's plan: ${plan}` });
  if (ctx.lengthHistory) lines.push({ key: "lengths", text: lengthsLine(ctx.lengthHistory) });
  if (ctx.welcomeBack) lines.push({ key: "welcome", text: WELCOME_BACK });
  return lines.slice(0, MAX_CONTEXT_LINES);
}

/** Planned against measured, as a fact: no advice, no verdict. */
export function lengthsLine(h: LengthHistory): string {
  const sessions = h.count === 1 ? "session" : `${h.count} sessions`;
  return `Your last ${sessions} started here: planned ${formatMinutes(h.plannedMedian)}, timer ${formatMinutes(h.timerMedian)} (medians).`;
}

/** "Last time (Tue 1 Dec), Thesis: next, the base case" */
export function pickUpLine(p: PickUp): string {
  return `Last time (${shortDate(p.localDate)}), ${p.intention}: ${p.nextStep}`;
}
