import { useRef, useState } from "react";
import type { Session } from "../../bindings/Session";
import { api } from "../../lib/api";
import { shortDateYear } from "../../lib/dates";
import { countedLine, feltLabel, foundLine } from "../../lib/session";
import { useChanged } from "../../lib/useChanged";
import { useQuery } from "../../lib/useQuery";
import { LinkButton } from "../LinkButton";
import { ErrorNote } from "../Page";
import { RecentSessions } from "./RecentSessions";

const look = (looking: boolean, words: string) =>
  looking ? api.lookBack(words) : Promise.resolve(null);

/** The latest sessions, and the way back to all the others: your own words find them. */
export function PastSessions({ recent }: { recent: Session[] }) {
  const [words, setWords] = useState("");
  const [all, setAll] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const looking = all || words.trim() !== "";
  const result = useQuery(look, looking, words.trim());
  useChanged(["sessions"], result.reload);
  const found = looking && !result.error ? result.data : null;

  return (
    <section aria-labelledby="past-heading" className="mt-12">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="past-heading">{looking ? "Past sessions" : "Recent sessions"}</h2>
        {recent.length > 0 && (
          // A form of its own: Ctrl Enter in here must not start or log a session.
          <form
            role="search"
            className="flex items-baseline gap-4"
            onSubmit={(e) => e.preventDefault()}
          >
            <LinkButton
              onClick={() => {
                setWords("");
                setAll(!looking);
              }}
            >
              {looking ? "Back to recent" : "Show all"}
            </LinkButton>
            <input
              ref={field}
              name="findWork"
              aria-label="Find past work"
              className="field w-56 py-1"
              placeholder="Find past work"
              autoComplete="off"
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </form>
        )}
      </div>
      {/* Always there, so that a screen reader hears what it says next. */}
      <p className="text-muted" role="status" data-testid="found">
        {found && foundLine(found)}
      </p>
      {looking ? (
        <>
          <ErrorNote message={result.error} />
          {found && <Entries sessions={found.sessions} />}
        </>
      ) : (
        <RecentSessions
          sessions={recent}
          onOpen={(s) => {
            // One line, as the field shows it.
            setWords(s.intention.replace(/\s+/g, " "));
            field.current?.focus();
          }}
        />
      )}
    </section>
  );
}

function Entries({ sessions }: { sessions: Session[] }) {
  return (
    // Yours to copy, into a report or a message.
    <ul className="mt-2 select-text" aria-label="Sessions found">
      {sessions.map((s) => (
        <li key={s.id} className="border-rule border-t py-3 wrap-anywhere">
          <p className="text-muted text-sm">
            {shortDateYear(s.localDate)} · {countedLine(s)}
            {s.quality !== null && ` · ${feltLabel(s.quality)}`}
            {s.status === "abandoned" && " · ended early"}
          </p>
          <p className="words text-lg">{s.intention}</p>
          {s.accomplished && <p className="mt-1 whitespace-pre-line">{s.accomplished}</p>}
          {s.nextStep && <p className="text-muted mt-1 whitespace-pre-line">Next: {s.nextStep}</p>}
        </li>
      ))}
    </ul>
  );
}
