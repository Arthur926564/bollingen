import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Session } from "../../bindings/Session";
import type { SessionByHand } from "../../bindings/SessionByHand";
import { api } from "../../lib/api";
import { shortDateYear } from "../../lib/dates";
import { focusHeading } from "../../lib/nav";
import { countedLine, dayAndMinutes, feltLabel, foundLine } from "../../lib/session";
import { useChanged } from "../../lib/useChanged";
import { useQuery } from "../../lib/useQuery";
import { useRun } from "../../lib/useRun";
import { LinkButton } from "../LinkButton";
import { ErrorNote } from "../Page";
import { ByHandForm } from "./ByHandForm";
import { LogForm } from "./LogForm";
import { RecentSessions } from "./RecentSessions";

const look = (looking: boolean, words: string) =>
  looking ? api.lookBack(words) : Promise.resolve(null);

/** The id of this part's title. */
export const PAST_TITLE = "past-heading";

/** The latest sessions, and the way back to all the others: your own words find them. */
export function PastSessions({
  recent,
  today,
  dayStartHour,
  onAdd,
  onDelete,
}: {
  recent: Session[];
  /** Undefined until it is known. */
  today: string | undefined;
  dayStartHour: number;
  onAdd: (session: SessionByHand) => Promise<Session>;
  /** Whether it was deleted. */
  onDelete: (session: Session) => Promise<boolean>;
}) {
  const [words, setWords] = useState("");
  const [all, setAll] = useState(false);
  // The recent session that was pressed: the list opens at it, however many share its words.
  const [pressed, setPressed] = useState<string>();
  // The form for a session the timer missed is open, or what it added.
  const [byHand, setByHand] = useState<"form" | Session>();
  // Once per press: a list that loads again must not take the focus from what you do meanwhile.
  const arrived = useRef(false);
  const arrive = (entry: HTMLElement | null) => {
    if (!entry || arrived.current) return;
    arrived.current = true;
    // Loaded only on a second try, after you went elsewhere: stay there.
    if (document.activeElement !== field.current) return;
    entry.focus({ preventScroll: true });
    entry.scrollIntoView({ block: "center" });
  };
  const field = useRef<HTMLInputElement>(null);
  // With the last session deleted there is nothing to look through, nor a way back from it.
  const looking = recent.length > 0 && (all || words.trim() !== "");
  // One thing at a time: a search closes the form, which keeps what you typed.
  if (looking && byHand) setByHand(undefined);
  const result = useQuery(look, looking, words.trim());
  useChanged(["sessions"], result.reload);
  const found = looking && !result.error ? result.data : null;

  return (
    <section aria-labelledby={PAST_TITLE} className="mt-12">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id={PAST_TITLE}>{looking ? "Past sessions" : "Recent sessions"}</h2>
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
                setPressed(undefined);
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
              onChange={(e) => {
                setWords(e.target.value);
                setPressed(undefined);
              }}
            />
          </form>
        )}
      </div>
      {/* Always there, so that a screen reader hears what it says next. */}
      <p className="text-muted" role="status" data-testid="found">
        {found
          ? foundLine(found)
          : typeof byHand === "object" && `Added “${byHand.intention}” (${dayAndMinutes(byHand)}).`}
      </p>
      {looking ? (
        <>
          <ErrorNote message={result.error} />
          {found && (
            <Entries
              sessions={found.sessions}
              pressed={pressed}
              arrive={arrive}
              onGone={() => field.current?.focus()}
              onDelete={async (session) => {
                // The last one found: back to the others, not to "Nothing found."
                if ((await onDelete(session)) && found.count === 1) {
                  setWords("");
                  setAll(false);
                }
              }}
            />
          )}
        </>
      ) : (
        <>
          <RecentSessions
            sessions={recent}
            onOpen={(s) => {
              // One line, as the field shows it.
              setWords(s.intention.replace(/\s+/g, " "));
              setPressed(s.id);
              arrived.current = false;
              // The button goes. The list takes the focus from here, if it loads.
              field.current?.focus();
            }}
          />
          {byHand === "form" && today ? (
            <ByHandForm
              today={today}
              dayStartHour={dayStartHour}
              onAdd={async (session) => {
                setByHand(await onAdd(session));
                // Searching already: stay there.
                if (document.activeElement !== field.current) focusHeading(PAST_TITLE);
              }}
              onCancel={() => {
                setByHand(undefined);
                focusHeading(PAST_TITLE);
              }}
            />
          ) : (
            recent.length > 0 &&
            today && (
              <p className="text-muted mt-3 text-sm">
                Forgot the timer?{" "}
                <LinkButton tone="ink" onClick={() => setByHand("form")}>
                  Add a session by hand
                </LinkButton>
              </p>
            )
          )}
        </>
      )}
    </section>
  );
}

function Entries({
  sessions,
  pressed,
  arrive,
  onGone,
  onDelete,
}: {
  sessions: Session[];
  /** The one asked for: in view, with the focus, and marked among others. */
  pressed: string | undefined;
  arrive: (entry: HTMLElement | null) => void;
  /** A corrected session no longer has the words searched for: it left the list. */
  onGone: () => void;
  onDelete: (session: Session) => Promise<unknown>;
}) {
  // One at a time. What you typed in it is kept if you leave the page.
  const [correcting, setCorrecting] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const { error, run } = useRun();
  const list = useRef<HTMLUListElement>(null);
  // Searched away: it must not open again, and take the focus, when the search finds it again.
  if (correcting !== undefined && !sessions.some((s) => s.id === correcting))
    setCorrecting(undefined);
  const close = (id: string) => {
    // At once: the button that opened it has to be there again to take the focus.
    flushSync(() => setCorrecting(undefined));
    const button = list.current?.querySelector<HTMLElement>(`[data-correct="${id}"]`);
    if (button) button.focus();
    else onGone();
  };
  return (
    // Yours to copy, into a report or a message.
    <ul ref={list} className="mt-2 select-text" aria-label="Sessions found">
      {sessions.map((s) => (
        <li
          key={s.id}
          ref={s.id === pressed ? arrive : undefined}
          tabIndex={s.id === pressed ? -1 : undefined}
          aria-current={s.id === pressed && sessions.length > 1 ? "true" : undefined}
          className="border-rule aria-[current=true]:bg-wash -mx-3 outline-none border-t px-3 py-3 wrap-anywhere"
        >
          <div className="text-muted flex items-baseline justify-between gap-4 text-sm">
            <p>
              {shortDateYear(s.localDate)} · {countedLine(s)}
              {s.quality !== null && ` · ${feltLabel(s.quality)}`}
              {s.status === "abandoned" && " · ended early"}
            </p>
            {correcting !== s.id && (
              <span className="flex shrink-0 gap-4">
                {s.loggedAt !== null && (
                  <LinkButton
                    data-correct={s.id}
                    aria-label={`Correct the log of ${shortDateYear(s.localDate)}: ${s.intention}`}
                    onClick={() => setCorrecting(s.id)}
                  >
                    Correct
                  </LinkButton>
                )}
                <LinkButton
                  aria-label={`Delete the session of ${shortDateYear(s.localDate)}: ${s.intention}`}
                  onClick={() => {
                    setDeleting(s.id);
                    void run(onDelete(s));
                  }}
                >
                  Delete
                </LinkButton>
              </span>
            )}
          </div>
          {deleting === s.id && <ErrorNote message={error} />}
          <p className="words text-lg">{s.intention}</p>
          {correcting === s.id ? (
            <Correction id={s.id} onClose={() => close(s.id)} />
          ) : (
            <>
              {s.accomplished && <p className="mt-1 whitespace-pre-line">{s.accomplished}</p>}
              {s.noTimerReason && <p className="text-muted mt-1">No timer: {s.noTimerReason}</p>}
              {s.nextStep && (
                <p className="text-muted mt-1 whitespace-pre-line">Next: {s.nextStep}</p>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Correction({ id, onClose }: { id: string; onClose: () => void }) {
  const ended = useQuery(api.endedSession, id);
  return (
    <div className="mt-3">
      <ErrorNote message={ended.error} />
      {ended.data && (
        <LogForm
          ended={ended.data}
          onLog={(entry) => api.logSession(id, entry).then(onClose)}
          onCancel={onClose}
        />
      )}
    </div>
  );
}
