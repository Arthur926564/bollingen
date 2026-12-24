import { useEffect } from "react";

/** Run `reload` every minute, for pages that show the time or "today" and may stay open
 * overnight. */
export function useEveryMinute(reload: () => void) {
  useEffect(() => {
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [reload]);
}
