import type { CommandError } from "../bindings/CommandError";
import type { ErrorKind } from "../bindings/ErrorKind";

/** Backend commands reject with a `CommandError`; anything else is a bug worth showing. */
export function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }
  return String(error);
}

/** The `kind` of a backend rejection, if it is one. */
export function errorKind(error: unknown): ErrorKind | undefined {
  if (typeof error === "object" && error !== null && "kind" in error) {
    return (error as CommandError).kind;
  }
  return undefined;
}
