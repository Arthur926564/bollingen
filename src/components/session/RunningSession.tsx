import { useEffect, useRef, useState } from "react";
import type { OpenSession } from "../../bindings/OpenSession";
import type { PickUp } from "../../bindings/PickUp";
import { pickUpLine } from "../../lib/focus";
import { forFocusedControl, isTyping } from "../../lib/nav";
import { formatClock, liveFocusedMs, remainingMs, sameWork } from "../../lib/session";
import { useNow } from "../../lib/useNow";
import { ErrorNote } from "../Page";

export interface SessionControls {
  toggle: () => Promise<unknown>;
  end: (abandoned: boolean) => Promise<unknown>;
  distraction: () => Promise<unknown>;
  mini: () => Promise<unknown>;
  pauseNote: (text: string) => Promise<unknown>;
}

export function RunningSession({
  open,
  controls,
  endRequested,
  onEndRequestSeen,
  plan,
  pickUp,
}: {
  open: OpenSession;
  /** Where the last session stopped: shown when this one is the same work. */
  pickUp?: PickUp | null;
  /** This week's if-then plan, shown while paused. */
  plan?: string | null;
  controls: SessionControls;
  /** The tray asked to end the session: show the end choices. */
  endRequested: boolean;
  onEndRequestSeen: () => void;
}) {
  const paused = open.session.status === "paused";
  const now = useNow(!paused);
  const remaining = remainingMs(open, now);
  const [endingLocally, setEndingLocally] = useState(false);
  const ending = endingLocally || endRequested;
  const setEnding = (value: boolean) => {
    setEndingLocally(value);
    if (!value) onEndRequestSeen();
  };
  const [error, setError] = useState<string>();
  const noteField = useRef<HTMLInputElement>(null);
  const run = (p: Promise<unknown>) =>
    p.then(
      () => setError(undefined),
      (e: unknown) => setError(String((e as Error).message ?? e)),
    );

  // Bound once (plan 2.7); it reads the latest state through `onKeyRef`.
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKeyRef.current = (e: KeyboardEvent) => {
      if (isTyping(e.target) || forFocusedControl(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (ending) {
        if (key === "escape") setEnding(false);
        else if (key === "enter") run(controls.end(false));
        else if (key === "a") run(controls.end(true));
        else return;
      } else if (key === "n" && paused) noteField.current?.focus();
      else if (key === " ") run(controls.toggle());
      else if (key === "d") run(controls.distraction());
      else if (key === "e") setEnding(true);
      else if (key === "m") run(controls.mini());
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const focusedMin = Math.floor(liveFocusedMs(open, now) / 60_000);

  return (
    <div className="flex min-h-full flex-col justify-between px-12 py-12">
      <div className="max-w-2xl">
        <p className="text-muted mb-2">{paused ? "Paused" : "Working on"}</p>
        <p className="words text-3xl leading-snug" data-testid="intention">
          {open.session.intention}
        </p>
        {(open.session.location || open.session.rules) && (
          <dl className="text-muted mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {open.session.location && (
              <>
                <dt>Where</dt>
                <dd className="text-ink">{open.session.location}</dd>
              </>
            )}
            {open.session.rules && (
              <>
                <dt>Rules</dt>
                <dd className="text-ink">{open.session.rules}</dd>
              </>
            )}
          </dl>
        )}
        {paused && open.pauseNote && !open.openPauseNote && (
          <p className="text-muted mt-6 max-w-lg" data-testid="stopped-at">
            You stopped at: <span className="text-ink">{open.pauseNote}</span>
          </p>
        )}
        {paused ? (
          <PauseNote
            key={`${open.session.id}-${open.pausedAt}`}
            initial={open.openPauseNote ?? ""}
            inputRef={noteField}
            onSave={(text) => run(controls.pauseNote(text))}
          />
        ) : open.pauseNote ? (
          <p className="text-muted mt-6 max-w-lg" data-testid="stopped-at">
            You stopped at: <span className="text-ink">{open.pauseNote}</span>
          </p>
        ) : (
          pickUp &&
          sameWork(pickUp.intention, open.session.intention) && (
            <p className="text-muted mt-6 max-w-lg" data-testid="running-pick-up">
              {pickUpLine(pickUp)}
            </p>
          )
        )}
        {paused && plan && (
          <p className="text-muted mt-6 max-w-lg" data-testid="paused-plan">
            This week's plan: {plan}
          </p>
        )}
        {open.session.interrupted && (
          <p className="text-muted mt-6 max-w-lg">
            The app was closed or the computer slept, so the session was paused at the last moment
            it was running. Resume when you're back at it.
          </p>
        )}
      </div>

      <div
        role="timer"
        aria-label={remaining >= 0 ? "Time remaining" : "Time over plan"}
        data-testid="remaining"
        className={`my-10 text-[clamp(5rem,16vw,11rem)] leading-none font-light tracking-tight ${paused ? "opacity-45" : ""}`}
      >
        {formatClock(remaining)}
        <div className="bg-rule mt-6 h-px w-full max-w-xl" aria-hidden>
          <div
            className={`h-px transition-[width] duration-1000 ease-linear ${remaining < 0 ? "bg-muted" : "bg-deep"}`}
            style={{
              width: `${Math.min(100, (liveFocusedMs(open, now) / (open.session.plannedMinutes * 60_000)) * 100)}%`,
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-6">
        {ending ? (
          // Distinct keys: the rows never share button elements, so keyboard focus on
          // Keep going never carries over to another button.
          <div
            key="ending"
            className="flex flex-wrap items-center gap-3"
            role="group"
            aria-label="End session"
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => run(controls.end(false))}
            >
              End and log <kbd>Enter</kbd>
            </button>
            <button type="button" className="btn" onClick={() => run(controls.end(true))}>
              Abandon <kbd>A</kbd>
            </button>
            <button type="button" className="btn" onClick={() => setEnding(false)}>
              Keep going <kbd>Esc</kbd>
            </button>
          </div>
        ) : (
          <div key="controls" className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn" onClick={() => run(controls.toggle())}>
              {paused ? "Resume" : "Pause"} <kbd>Space</kbd>
            </button>
            <button type="button" className="btn" onClick={() => setEnding(true)}>
              End <kbd>E</kbd>
            </button>
            <button
              type="button"
              className="btn"
              title="A small timer that stays with you in other windows"
              onClick={() => run(controls.mini())}
            >
              Mini window <kbd>M</kbd>
            </button>
          </div>
        )}
        <div className="text-muted flex items-center gap-5">
          <span>{focusedMin} min focused</span>
          <button
            type="button"
            className="btn"
            data-testid="distraction"
            onClick={() => run(controls.distraction())}
          >
            Urge resisted
            <span className="text-ink font-semibold" data-testid="distraction-count">
              {open.distractionCount}
            </span>
            <kbd>D</kbd>
          </button>
        </div>
      </div>
      <ErrorNote message={error} />
    </div>
  );
}

/**
 * Where you stopped, while paused: never focused for you, never required. Saved as you type
 * (after a short pause), on Enter, when the field loses focus and when the pause ends, so a
 * resume from the tray or a shortcut keeps what you wrote.
 */
function PauseNote({
  initial,
  inputRef,
  onSave,
}: {
  initial: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onSave: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  const saved = useRef(initial);
  const latest = useRef(initial);
  const save = useRef(onSave);
  useEffect(() => {
    latest.current = text;
    save.current = onSave;
  });
  const flush = () => {
    if (latest.current !== saved.current) {
      saved.current = latest.current;
      save.current(latest.current);
    }
  };
  useEffect(() => {
    const t = setTimeout(flush, 800);
    return () => clearTimeout(t);
  }, [text]);
  // The pause ends (resume, end): keep what was typed.
  useEffect(() => flush, []);

  return (
    <label className="mt-6 grid max-w-lg gap-1.5">
      <span className="text-muted">
        Where you stopped <span className="text-sm">(optional)</span>
      </span>
      <input
        ref={inputRef}
        name="pauseNote"
        maxLength={280}
        className="field words"
        placeholder="Halfway through the proof of lemma 4; next, the base case."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={flush}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            flush();
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
