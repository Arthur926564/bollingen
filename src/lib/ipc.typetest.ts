// Never run: `tsc` checks that these calls are refused, so the contract keeps biting (plan
// 3.1). If one stops being an error, `@ts-expect-error` fails the check.
import { call } from "./ipc";

export const refused = [
  // @ts-expect-error: no such command.
  () => call("plan_start"),
  // @ts-expect-error: the argument is `blockId`, as Tauri names `block_id`.
  () => call("plan_start_block", { block_id: "b1" }),
  // @ts-expect-error: `id` is required.
  () => call("session_delete"),
  // @ts-expect-error: `abandoned` is a boolean.
  () => call("session_end", { abandoned: "yes" }),
  // @ts-expect-error: the result is a plan, not a session.
  (): Promise<{ intention: string }> => call("plan_load"),
];

// And these are fine: optional arguments may be left out.
export const accepted = [() => call("plan_load"), () => call("plan_load", { date: "2026-12-18" })];
