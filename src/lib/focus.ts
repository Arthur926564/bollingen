import type { FocusContext } from "../bindings/FocusContext";
import type { LengthHistory } from "../bindings/LengthHistory";
import type { PickUp } from "../bindings/PickUp";
import { shortDate } from "./dates";
import { planSentence } from "./review";
import { WELCOME_BACK } from "./scoreboard";
import { formatMinutes } from "./session";

export interface ContextLine {
  key: string;
  text: string;
  /** "Continue this": fills the start form. */
  fill?: { intention: string };
}

/** The lines the core chose to show above the start form (`ctx.lines`), worded. */
export function contextLines(ctx: FocusContext | undefined): ContextLine[] {
  if (!ctx) return [];
  return ctx.lines.flatMap((line): ContextLine[] => {
    switch (line) {
      case "pickUp":
        return ctx.pickUp
          ? [
              {
                key: "pick-up",
                text: pickUpLine(ctx.pickUp),
                fill: { intention: ctx.pickUp.intention },
              },
            ]
          : [];
      case "plan": {
        const plan = ctx.plan && planSentence(ctx.plan.planIf, ctx.plan.planThen);
        return plan ? [{ key: "plan", text: `This week's plan: ${plan}` }] : [];
      }
      case "lengths":
        return ctx.lengthHistory ? [{ key: "lengths", text: lengthsLine(ctx.lengthHistory) }] : [];
      case "welcomeBack":
        return [{ key: "welcome", text: WELCOME_BACK }];
    }
  });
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
