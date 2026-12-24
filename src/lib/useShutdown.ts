import { useEffect } from "react";
import { api } from "./api";
import { useChanged } from "./useChanged";
import { useQuery } from "./useQuery";

/** Today's shutdown state; rechecked every minute so the calm state lifts in the morning. On
 * failure the last state stays: a flaky minute never lifts the calm or brings it back. */
export function useShutdown() {
  const { data: state, error, reload } = useQuery(api.shutdownState);
  useEffect(() => {
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [reload]);
  useChanged(["shutdown", "plan", "settings", "sessions"], reload);
  return { state, error, reload };
}
