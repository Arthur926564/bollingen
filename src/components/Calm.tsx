import { useEffect, useState } from "react";
import { LinkButton } from "./LinkButton";
import type { ShutdownState } from "../bindings/ShutdownState";
import { api } from "../lib/api";
import { useRun } from "../lib/useRun";
import { ErrorNote } from "./Page";
import { opensAgain } from "../lib/dates";
import { clockLabel } from "../lib/timeline";

const time = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** After the shutdown: nothing to do here until tomorrow, and no way back but for a mistake
 * noticed at once (D61). */
export function Calm({ state }: { state: ShutdownState }) {
  // Counted from when the state was read: each read says what is left.
  const [closed, setClosed] = useState<ShutdownState>();
  useEffect(() => {
    if (state.undoMsLeft <= 0) return;
    const id = setTimeout(() => setClosed(state), state.undoMsLeft);
    return () => clearTimeout(id);
  }, [state]);
  const undoable = state.undoMsLeft > 0 && closed !== state;
  const { error, run } = useRun();
  const first = state.tomorrow.find((b) => b.kind === "deep") ?? state.tomorrow[0];
  return (
    <div className="bg-paper text-ink grid h-full place-items-center px-10" data-testid="calm">
      <div className="max-w-md">
        <p className="words text-4xl leading-snug">Your workday is over.</p>
        <p className="text-muted mt-3">
          Shutdown complete at {state.completedAt !== null ? time(state.completedAt) : "—"}.
          {first
            ? ` Tomorrow starts with “${first.title || "Untitled"}” at ${clockLabel(first.startMin)}.`
            : ""}
        </p>
        <p className="text-muted mt-1">Bollingen opens again on {opensAgain(state)}.</p>
        {/* Keeps its height, so that nothing moves when Undo goes. */}
        <div className="text-muted mt-12 min-h-6">
          {undoable && (
            <p className="text-sm">
              Pressed by mistake?{" "}
              <LinkButton tone="deep" onClick={() => run(api.shutdownUndo())}>
                Undo
              </LinkButton>
            </p>
          )}
          <ErrorNote message={undoable ? error : undefined} />
        </div>
      </div>
    </div>
  );
}
