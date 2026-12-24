import type { EndedSession } from "../bindings/EndedSession";
import type { OpenSession } from "../bindings/OpenSession";
import { api } from "./api";
import { useChanged } from "./useChanged";
import { useQuery } from "./useQuery";

export interface SessionState {
  loaded: boolean;
  open: OpenSession | null;
  awaitingLog: EndedSession[];
  error?: string;
}

async function load(): Promise<Pick<SessionState, "open" | "awaitingLog">> {
  const [open, awaitingLog] = await Promise.all([api.currentSession(), api.awaitingLog()]);
  // Extrapolate from when the snapshot arrived, by this clock, so the countdown never depends
  // on the backend and the webview agreeing on the time.
  return { open: open && { ...open, asOf: Date.now() }, awaitingLog };
}

/** The open session and sessions waiting for a log, kept in sync with the backend. */
export function useSessionState(): SessionState {
  const { data, error, reload } = useQuery(load);
  useChanged(["sessions"], reload);
  return {
    loaded: data !== undefined,
    open: data?.open ?? null,
    awaitingLog: data?.awaitingLog ?? [],
    error,
  };
}
