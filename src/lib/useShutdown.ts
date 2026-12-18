import { useCallback, useEffect, useState } from "react";
import type { ShutdownState } from "../bindings/ShutdownState";
import { api } from "./api";
import { errorMessage } from "./errors";
import { useChanged } from "./useChanged";

/** Today's shutdown state; rechecked every minute so the calm state lifts in the morning. */
export function useShutdown() {
  const [state, setState] = useState<ShutdownState>();
  const [error, setError] = useState<string>();
  // On failure the last state stays: a flaky minute never lifts the calm or brings it back.
  const reload = useCallback(() => {
    api.shutdownState().then(
      (s) => {
        setState(s);
        setError(undefined);
      },
      (e: unknown) => setError(errorMessage(e)),
    );
  }, []);
  useEffect(() => {
    reload();
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [reload]);
  useChanged(["shutdown", "plan", "settings", "sessions"], reload);
  return { state, error, reload };
}
