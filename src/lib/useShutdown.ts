import { api } from "./api";
import { useChanged } from "./useChanged";
import { useEveryMinute } from "./useEveryMinute";
import { useQuery } from "./useQuery";

/** Today's shutdown state; rechecked every minute so the calm state lifts in the morning. On
 * failure the last state stays: a flaky minute never lifts the calm or brings it back. */
export function useShutdown() {
  const { data: state, error, reload } = useQuery(api.shutdownState);
  useEveryMinute(reload);
  useChanged(["shutdown", "plan", "settings", "sessions", "review"], reload);
  return { state, error, reload };
}
