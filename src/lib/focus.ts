import type { FocusContext } from "../bindings/FocusContext";
import { WELCOME_BACK } from "./scoreboard";

export interface ContextLine {
  key: string;
  text: string;
}

/** At most this many lines above the start form, so it stays a form. */
export const MAX_CONTEXT_LINES = 3;

/** The quiet lines shown above the start form, most useful first. */
export function contextLines(ctx: FocusContext | undefined): ContextLine[] {
  if (!ctx) return [];
  const lines: ContextLine[] = [];
  if (ctx.welcomeBack) lines.push({ key: "welcome", text: WELCOME_BACK });
  return lines.slice(0, MAX_CONTEXT_LINES);
}
