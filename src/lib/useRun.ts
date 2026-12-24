import { useCallback, useState } from "react";
import { errorMessage } from "./errors";

/** Run a backend call from a button or a form: a failure is kept in `error` to show, and
 * the next success clears it. */
export function useRun() {
  const [error, setError] = useState<string>();
  const run = useCallback(
    (work: Promise<unknown>): Promise<void> =>
      work.then(
        () => setError(undefined),
        (e: unknown) => setError(errorMessage(e)),
      ),
    [],
  );
  return { error, setError, run };
}
