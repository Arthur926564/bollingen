import { ErrorNote, Page } from "../components/Page";
import { LogForm } from "../components/session/LogForm";
import { PastSessions } from "../components/session/PastSessions";
import { RunningSession } from "../components/session/RunningSession";
import { StartForm } from "../components/session/StartForm";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { contextLines } from "../lib/focus";
import { planSentence } from "../lib/review";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useQuery } from "../lib/useQuery";
import type { SessionState } from "../lib/useSessionState";

/** Sessions listed under the form; the rest of the notebook is behind "Find past work". */
const RECENT = 8;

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
      <ErrorNote message={sessions.error ?? recent.error ?? context.error} />
      {toLog ? (
        <LogForm
          key={toLog.session.id}
          ended={toLog}
          onLog={(entry) => api.logSession(toLog.session.id, entry)}
        />
      ) : (
        <StartForm
          defaultMinutes={Number(settings.data.defaultSessionMinutes)}
          focusSignal={requests.startSignal}
          context={contextLines(context.data)}
          onStart={api.startSession}
        />
      )}
      <PastSessions recent={recent.data ?? []} />
    </Page>
  );
}
