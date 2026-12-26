import type { Session } from "../../bindings/Session";
import { countedLine, feltLabel } from "../../lib/session";

export function RecentSessions({
  sessions,
  onOpen,
}: {
  sessions: Session[];
  /** Asks for everything about this session's work. */
  onOpen: (session: Session) => void;
}) {
  if (sessions.length === 0) {
    return <p className="text-muted">Finished sessions appear here.</p>;
  }
  return (
    <>
      <p className="text-muted mb-3 text-sm">Press a session to read, correct or delete it.</p>
      <ul className="divide-rule border-rule divide-y border-y" aria-label="Recent sessions">
        {sessions.map((s) => (
          <li key={s.id} className="grid grid-cols-[6.5rem_1fr_auto] items-baseline gap-4 py-2.5">
            <span className="text-muted">{s.localDate}</span>
            <span className="truncate">
              <button
                type="button"
                className="max-w-full cursor-pointer truncate align-bottom underline-offset-2 hover:underline"
                title={`Sessions with the same words: ${s.intention}`}
                onClick={() => onOpen(s)}
              >
                {s.intention}
              </button>
              {s.status === "abandoned" && <span className="text-muted"> (ended early)</span>}
            </span>
            <span className={s.loggedMinutes === null ? "text-muted" : ""}>
              {countedLine(s)}
              {s.quality !== null && <span className="text-muted"> · {feltLabel(s.quality)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
