import type { PlanOutcome } from "../../bindings/PlanOutcome";
import type { ReviewData } from "../../bindings/ReviewData";
import { targetHours } from "../../lib/review";

/** What you answer in a review: kept while you are on another page. */
export interface Answers {
  wentWell: string;
  /** The change in one of two forms: free text (older reviews) or an if-then plan. */
  freeText: boolean;
  toChange: string;
  planIf: string;
  planThen: string;
  outcome: PlanOutcome | null;
  hours: number;
}

export function asStored({ review, change, nextWeekTarget }: ReviewData): Answers {
  // Once completed, its target is in force, or a newer one from the Scoreboard is.
  const draftTarget = review?.completedAt == null ? review?.nextTargetMinutes : undefined;
  return {
    wentWell: review?.wentWell ?? "",
    freeText: change?.kind === "freeText",
    toChange: change?.kind === "freeText" ? change.text : "",
    planIf: change?.kind === "plan" ? change.planIf : "",
    planThen: change?.kind === "plan" ? change.planThen : "",
    outcome: review?.previousPlanOutcome ?? null,
    hours: targetHours(draftTarget ?? nextWeekTarget),
  };
}
