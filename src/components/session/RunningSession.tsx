import { useEffect, useRef, useState } from "react";
import type { OpenSession } from "../../bindings/OpenSession";
import type { PickUp } from "../../bindings/PickUp";
import { pickUpLine } from "../../lib/focus";
import { formatClock, liveFocusedMs, remainingMs, sameWork } from "../../lib/session";
import { useShortcuts } from "../../lib/shortcuts";
import { useNow } from "../../lib/useNow";
import { useRun } from "../../lib/useRun";
import { ErrorNote } from "../Page";

/** For this long, the end choices say what to do about a session started by mistake. */
const MIS_START_MS = 5 * 60_000;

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
  const { error, run } = useRun();
  const noteField = useRef<HTMLInputElement>(null);

  // `false` leaves the key alone: these work only while the end choices aren't shown, and the
  // others only while they are.
  const choosing = (does: () => unknown) => () => (ending ? does() : false);
  const working = (does: () => unknown) => () => (ending ? false : does());
  useShortcuts("ending", {
    log: choosing(() => run(controls.end(false))),
    abandon: choosing(() => run(controls.end(true))),
    keepGoing: choosing(() => setEnding(false)),
  });
  useShortcuts("session", {
    toggle: working(() => run(controls.toggle())),
    note: () => {
      if (ending || !paused) return false;
      noteField.current?.focus();
    },
    urge: working(() => run(controls.distraction())),
    end: working(() => setEnding(true)),
    mini: working(() => run(controls.mini())),
  });

  const misStart = liveFocusedMs(open, now) < MIS_START_MS;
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
            onSave={(text) => {
              const saving = controls.pauseNote(text);
              void run(saving);
              return saving;
            }}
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
        className={`my-10 text-[clamp(5rem,16vw,11rem)] leading-none font-light tracking-tight ${paused ? "text-muted" : ""}`}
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

      {/* One line or two by the window's width alone, with room for the widest choices: wrapping
          by itself would move the timer when they open. */}
      <div className="relative flex flex-col items-start justify-between gap-6 min-[1080px]:flex-row min-[1080px]:items-center">
        {ending && misStart && !error && (
          // Out of the flow: the timer must not move when the choices open.
          <p className="text-muted absolute top-full mt-3 text-sm">
            Started by mistake? End it, then delete it on the next page.
          </p>
        )}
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
            <button
              type="button"
              className="btn"
              title="Stopped before it was done: the log asks what got in the way"
              onClick={() => run(controls.end(true))}
            >
              End early <kbd>A</kbd>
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
  /** Rejects when it could not be saved. */
  onSave: (text: string) => Promise<unknown>;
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
      const before = saved.current;
      const sent = latest.current;
      saved.current = sent;
      // Refused: not saved after all, so the next change or leaving the field tries again.
      save.current(sent).catch(() => {
        if (saved.current === sent) saved.current = before;
      });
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
