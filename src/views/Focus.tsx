import { useRef } from "react";
import type { Session } from "../bindings/Session";
import { ErrorNote, Page, PAGE_TITLE } from "../components/Page";
import { SESSION_UNDO_MS, UndoNote, useUndo } from "../components/UndoNote";
import { LogForm } from "../components/session/LogForm";
import { PAST_TITLE, PastSessions } from "../components/session/PastSessions";
import { RunningSession } from "../components/session/RunningSession";
import { StartForm } from "../components/session/StartForm";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { contextLines } from "../lib/focus";
import { focusHeading } from "../lib/nav";
import { planSentence } from "../lib/review";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useQuery } from "../lib/useQuery";
import { useRun } from "../lib/useRun";
import type { SessionState } from "../lib/useSessionState";

/** Sessions listed under the form; the rest of the notebook is behind "Find past work". */
const RECENT = 8;

/** After a delete, the next session's Delete may be under the pointer: a double click's second
 * press must not take that one too, whose undo would replace the first's. */
const SECOND_PRESS_MS = 500;

export interface FocusRequests {
  /** Bumped when the tray or a shortcut asks to start a session. */
  startSignal: number;
  endRequested: boolean;
  clearEndRequest: () => void;
}

export function Focus({ sessions, requests }: { sessions: SessionState; requests: FocusRequests }) {
  const settings = useQuery(api.getSettings);
  const recent = useQuery(api.recentSessions, RECENT);
  useChanged(["sessions"], recent.reload);
  const context = useQuery(api.focusContext);
  useChanged(["sessions", "review", "plan", "settings"], context.reload);
  // Left open overnight: the day's lines (this week's plan, where you stopped) move on too.
  useEveryMinute(context.reload);

  const { open, awaitingLog } = sessions;
  const { remove, undo, error: undoError } = useDeleteSession();
  // Moved on: a note left over would come back with this session's log.
  if (open && undo.session) undo.forget();
  // Settings give the start form its default length: without them, say why nothing shows.
  if (!sessions.loaded || !settings.data)
    return <ErrorNote message={sessions.error ?? settings.error} />;

  if (open) {
    return (
      <RunningSession
        open={open}
        endRequested={requests.endRequested}
        onEndRequestSeen={requests.clearEndRequest}
        plan={
          context.data?.plan && planSentence(context.data.plan.planIf, context.data.plan.planThen)
        }
        pickUp={context.data?.pickUp}
        controls={{
          toggle: () =>
            open.session.status === "paused" ? api.resumeSession() : api.pauseSession(),
          end: (abandoned) => {
            requests.clearEndRequest();
            return api.endSession(abandoned);
          },
          distraction: () => api.recordDistraction(),
          mini: () => api.toggleMini(),
          pauseNote: (text) => api.setPauseNote(open.session.id, text),
        }}
      />
    );
  }

  const toLog = awaitingLog[0];
  return (
    <Page
      title={toLog ? "Log your session" : "Start a deep session"}
      why={toLog ? undefined : EVIDENCE.focus}
    >
      <ErrorNote message={sessions.error ?? undoError ?? recent.error ?? context.error} />
      {toLog ? (
        <LogForm
          key={toLog.session.id}
          ended={toLog}
          onLog={(entry) => api.logSession(toLog.session.id, entry)}
          onDelete={() => remove(toLog.session, PAGE_TITLE)}
        />
      ) : (
        <StartForm
          defaultMinutes={Number(settings.data.defaultSessionMinutes)}
          focusSignal={requests.startSignal}
          // In a field, Ctrl Z would be the field's.
          takeFocus={!undo.session}
          context={contextLines(context.data)}
          onStart={api.startSession}
        />
      )}
      <PastSessions
        recent={recent.data ?? []}
        onDelete={(session) => remove(session, PAST_TITLE)}
      />
      <UndoNote title={undo.session?.intention} untitled="the session" onUndo={undo.putBack} />
    </Page>
  );
}

/** Deleting a session, and taking that back (D60). */
function useDeleteSession() {
  // Offered at the press, not at the answer: the pages hear of the delete before it, and the start
  // form that then appears must already know.
  const { deleted, offer, forget } = useUndo<{ session: Session; heading: string }>(
    SESSION_UNDO_MS,
  );
  const { error, run } = useRun();
  // The latest delete, and when it was done: until then, no other.
  const last = useRef<{ call: Promise<unknown>; doneAt: number }>(undefined);

  /** `heading`: the id of the one that takes the focus, as the button pressed goes. */
  const remove = async (session: Session, heading: string) => {
    if (last.current && Date.now() - last.current.doneAt < SECOND_PRESS_MS) return;
    const call = api.deleteSession(session.id);
    const mine = { call, doneAt: Infinity };
    last.current = mine;
    offer({ session, heading });
    try {
      await call;
      mine.doneAt = Date.now();
      focusHeading(heading);
    } catch (e) {
      last.current = undefined;
      forget();
      throw e;
    }
  };
  const putBack = () => {
    if (!deleted) return;
    const restored = Promise.resolve(last.current?.call)
      .then(() => api.restoreSession(deleted.session.id))
      .then(() => {
        forget();
        focusHeading(deleted.heading);
      });
    // Refused: the note stays, to try again.
    void run(restored);
  };
  return { remove, undo: { session: deleted?.session, putBack, forget }, error };
}
