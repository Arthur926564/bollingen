import { ErrorNote, Page } from "../components/Page";
import { UndoNote } from "../components/UndoNote";
import { LogForm } from "../components/session/LogForm";
import { PAST_TITLE, PastSessions } from "../components/session/PastSessions";
import { RunningSession } from "../components/session/RunningSession";
import { StartForm } from "../components/session/StartForm";
import type { useDeleteSession } from "../components/session/useDeleteSession";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { contextLines } from "../lib/focus";
import { planSentence } from "../lib/review";
import { dayAndMinutes } from "../lib/session";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useQuery } from "../lib/useQuery";
import type { SessionState } from "../lib/useSessionState";

/** Sessions listed under the form; the rest of the notebook is behind "Find past work". */
const RECENT = 8;

/** The id of this page's title, which no other page has. */
const TITLE = "focus-title";

export interface FocusRequests {
  /** Bumped when the tray or a shortcut asks to start a session. */
  startSignal: number;
  endRequested: boolean;
  clearEndRequest: () => void;
}

export function Focus({
  sessions,
  requests,
  deletion,
}: {
  sessions: SessionState;
  requests: FocusRequests;
  /** Held by `App`, so that Undo is still there when you come back to this page. */
  deletion: ReturnType<typeof useDeleteSession>;
}) {
  const settings = useQuery(api.getSettings);
  const recent = useQuery(api.recentSessions, RECENT);
  useChanged(["sessions"], recent.reload);
  const context = useQuery(api.focusContext);
  useChanged(["sessions", "review", "plan", "settings"], context.reload);
  // Left open overnight: the day's lines (this week's plan, where you stopped) move on too.
  useEveryMinute(context.reload);

  const { open, awaitingLog } = sessions;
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
      titleId={TITLE}
      title={toLog ? "Log your session" : "Start a deep session"}
      why={toLog ? undefined : EVIDENCE.focus}
    >
      <ErrorNote message={sessions.error ?? deletion.error ?? recent.error ?? context.error} />
      {toLog ? (
        <LogForm
          key={toLog.session.id}
          ended={toLog}
          onLog={(entry) => api.logSession(toLog.session.id, entry)}
          onDelete={() => deletion.remove(toLog.session, TITLE)}
        />
      ) : (
        <StartForm
          defaultMinutes={Number(settings.data.defaultSessionMinutes)}
          focusSignal={requests.startSignal}
          // In a field, Ctrl Z would be the field's.
          takeFocus={!deletion.deleted}
          context={contextLines(context.data)}
          onStart={api.startSession}
        />
      )}
      <PastSessions
        recent={recent.data ?? []}
        today={context.data?.today}
        dayStartHour={settings.data.dayStartHour}
        onAdd={async (session) => {
          const added = await api.addSessionByHand(session);
          deletion.forget();
          return added;
        }}
        onDelete={(session) => deletion.remove(session, PAST_TITLE)}
      />
      <UndoNote
        title={deletion.deleted?.intention}
        detail={deletion.deleted && dayAndMinutes(deletion.deleted)}
        untitled="the session"
        onUndo={deletion.putBack}
      />
    </Page>
  );
}
