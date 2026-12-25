import { useState } from "react";
import type { LookBack } from "../../bindings/LookBack";
import type { Session } from "../../bindings/Session";
import { api } from "../../lib/api";
import { shortDateYear } from "../../lib/dates";
import { countedLine, feltLabel, foundLine } from "../../lib/session";
import { useChanged } from "../../lib/useChanged";
import { useQuery } from "../../lib/useQuery";
import { LinkButton } from "../LinkButton";
import { ErrorNote } from "../Page";
import { RecentSessions } from "./RecentSessions";

/** The latest sessions, and the way back to all the others: your own words find them. */
export function PastSessions({ recent }: { recent: Session[] }) {
  const [words, setWords] = useState("");
  const [all, setAll] = useState(false);
  const looking = all || words.trim() !== "";
  const close = () => {
    setWords("");
    setAll(false);
  };

  return (
    <section aria-labelledby="past-heading" className="mt-12">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="past-heading">{looking ? "Past sessions" : "Recent sessions"}</h2>
        {recent.length > 0 && (
          <div className="flex items-baseline gap-4">
            <LinkButton onClick={looking ? close : () => setAll(true)}>
              {looking ? "Back to recent" : "Show all"}
            </LinkButton>
            <input
              name="findWork"
              aria-label="Find past work"
              className="field w-56 py-1"
              placeholder="Find past work"
              autoComplete="off"
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </div>
        )}
      </div>
      {looking ? (
        <Found words={words.trim()} />
      ) : (
        <RecentSessions sessions={recent} onOpen={(s) => setWords(s.intention)} />
      )}
    </section>
  );
}

function Found({ words }: { words: string }) {
  const found = useQuery(api.lookBack, words);
  useChanged(["sessions"], found.reload);
  return (
    <>
      <ErrorNote message={found.error} />
      {found.data && <Entries found={found.data} />}
    </>
  );
}

function Entries({ found }: { found: LookBack }) {
  return (
    <>
      <p className="text-muted" role="status" data-testid="found">
        {foundLine(found)}
      </p>
      {/* Yours to copy, into a report or a message. */}
      <ul className="mt-2 select-text" aria-label="Past sessions">
        {found.sessions.map((s) => (
          <li key={s.id} className="border-rule border-t py-3">
            <p className="text-muted text-sm">
              {shortDateYear(s.localDate)} · {countedLine(s)}
              {s.quality !== null && ` · ${feltLabel(s.quality)}`}
              {s.status === "abandoned" && " · ended early"}
            </p>
            <p className="words text-lg">{s.intention}</p>
            {s.accomplished && <p className="mt-1 whitespace-pre-line">{s.accomplished}</p>}
            {s.nextStep && (
              <p className="text-muted mt-1 whitespace-pre-line">Next: {s.nextStep}</p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
