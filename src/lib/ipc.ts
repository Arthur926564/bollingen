import { invoke, type InvokeArgs } from "@tauri-apps/api/core";
import type { Commands } from "../bindings/Commands";

/** A command's arguments and result, from the Rust signatures (plan 3.1). */
type Args<K extends keyof Commands> = Commands[K]["args"];
type Result<K extends keyof Commands> = Commands[K]["result"];

/**
 * Call a backend command. The name, the argument names and types, and the result all come
 * from `Commands`, generated from the `#[tauri::command]` functions: a renamed argument
 * fails `tsc`, not the running app. Arguments may be left out when none is required.
 */
export function call<K extends keyof Commands>(
  cmd: K,
  ...args: Record<string, never> extends Args<K> ? [args?: Args<K>] : [args: Args<K>]
): Promise<Result<K>> {
  return invoke<Result<K>>(cmd, args[0] as InvokeArgs | undefined);
}
