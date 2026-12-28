import { useEffect, useState, type ReactNode } from "react";
import { VIEWS, leaveField, type ViewId } from "./lib/nav";
import { useAppShortcuts } from "./lib/shortcuts";
import { api } from "./lib/api";
import { longDate } from "./lib/dates";
import { useQuery } from "./lib/useQuery";
import { useSessionState } from "./lib/useSessionState";
import { Calm } from "./components/Calm";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LinkButton } from "./components/LinkButton";
import { ErrorNote } from "./components/Page";
import { Mark } from "./components/Mark";
import { SessionChip } from "./components/session/SessionChip";
import { useDeleteSession } from "./components/session/useDeleteSession";
import { KeyboardHelp } from "./components/KeyboardHelp";
import { useShutdown } from "./lib/useShutdown";
import { useTheme } from "./lib/theme";
import { BlockingView } from "./views/BlockingView";
import { Focus } from "./views/Focus";
import { ReviewView } from "./views/ReviewView";
import { ShutdownView } from "./views/ShutdownView";
import { PlanPage } from "./views/PlanPage";
import { ScoreboardView } from "./views/ScoreboardView";
import { SettingsView } from "./views/SettingsView";
import { keyLabel } from "./lib/platform";

export function App() {
  const [view, setView] = useState<ViewId>("focus");
  const [leftAlone, setLeftAlone] = useState<string[]>([]);
  // A change to the plan that was refused once you had left it: said on the page you went to.
  const [lost, setLost] = useState<string>();
  const [recoverySeen, setRecoverySeen] = useState(false);
  const sessions = useSessionState();
  const deletion = useDeleteSession(sessions.open !== null);
  const shutdown = useShutdown();
  // Labels a dev build and tells of a damaged database: if it fails, Settings says so.
  const info = useQuery(api.appInfo);
  const recovered = info.data?.recovered;
  useTheme();
  // Where Plan opens: today, unless a link elsewhere asks for another day or a week.
  const [planAt, setPlanAt] = useState<{ date?: string; week?: boolean }>({});
  // A section of Settings to bring into view when a link elsewhere opens it.
  const [settingsSection, setSettingsSection] = useState<string>();
  // While a session is open the whole app goes deep; see `[data-depth]` in index.css.
  const deep = sessions.open !== null;

  const [help, setHelp] = useState(false);
  const [startSignal, setStartSignal] = useState(0);
  const [endRequested, setEndRequested] = useState(false);
  useEffect(
    () =>
      api.onRequest((request) => {
        leaveField();
        setView("focus");
        if (request === "focusStart") setStartSignal((n) => n + 1);
        else setEndRequested(true);
      }),
    [],
  );

  const goTo = (next: ViewId) => {
    leaveField();
    if (next === "plan") setPlanAt({});
    setView(next);
  };
  const calm = shutdown.state?.done && !deep ? shutdown.state : undefined;
  // The calm screen has no help to show: opened there, it would appear the next morning.
  useAppShortcuts({ showHelp: () => (calm ? undefined : setHelp(true)), goTo });

  if (calm) return <Calm state={calm} />;

  return (
    <div
      data-depth={deep ? "deep" : "surface"}
      className="bg-paper text-ink grid h-full grid-cols-[11.5rem_1fr] transition-colors duration-700"
    >
      <nav aria-label="Main" className="border-rule flex flex-col gap-0.5 border-r px-3 py-6">
        <p className="mb-6 flex items-start gap-2.5 px-3 font-semibold">
          <Mark />
          <span>
            Bollingen
            {info.data?.dev && (
              <span className="text-muted block text-xs font-normal" data-testid="dev-badge">
                dev build
              </span>
            )}
          </span>
        </p>
        {VIEWS.map((item, i) => (
          <button
            key={item.id}
            type="button"
            data-view={item.id}
            aria-current={view === item.id ? "page" : undefined}
            className="text-muted hover:text-ink hover:bg-wash/50 aria-[current=page]:bg-wash aria-[current=page]:text-ink flex cursor-pointer items-center justify-between rounded-md px-3 py-1.5 text-left transition-colors duration-150 aria-[current=page]:font-medium"
            onClick={() => goTo(item.id)}
          >
            {item.label}
            <kbd aria-hidden title={`${i + 1} or ${keyLabel(`Alt+${i + 1}`)}`}>
              {i + 1}
            </kbd>
          </button>
        ))}
        {sessions.open && view !== "focus" && (
          <SessionChip open={sessions.open} onClick={() => setView("focus")} />
        )}
      </nav>
      {/* `relative`: what is hidden from sight only is placed in here, or the window scrolls too. */}
      <main className="relative overflow-y-auto">
        {/* Outside the page: going to another one must not have it read out again. */}
        {recovered && !recoverySeen && (
          <Notice
            onDismiss={() => {
              setRecoverySeen(true);
              // If that fails, the next start says it again.
              api.recoverySeen().catch(() => {});
            }}
          >
            The file with your data was {recovered.damaged ? "damaged" : "gone"}, so Bollingen
            opened its copy of {longDate(recovered.day)}. Anything you added after that copy was
            made is missing.
            {recovered.damaged && ` The damaged file is kept: ${recovered.damaged}`}
          </Notice>
        )}
        {lost && <Notice onDismiss={() => setLost(undefined)}>{lost}</Notice>}
        <div key={view} className="view-in h-full">
          <ErrorBoundary page>
            {shutdown.error && view !== "shutdown" && (
              <div className="px-12 pt-4">
                <ErrorNote message={`Couldn't read today's shutdown: ${shutdown.error}`} />
              </div>
            )}
            {view === "focus" && (
              <Focus
                sessions={sessions}
                deletion={deletion}
                requests={{
                  startSignal,
                  endRequested: endRequested && deep,
                  clearEndRequest: () => setEndRequested(false),
                }}
              />
            )}
            {view === "plan" && (
              <PlanPage
                key={JSON.stringify(planAt)}
                initialDate={planAt.date}
                initialWeek={planAt.week}
                leftAlone={leftAlone}
                onLeaveAlone={(key) => setLeftAlone((keys) => [...keys, key])}
                onLost={setLost}
                hasOpenSession={deep}
                onSessionStarted={() => setView("focus")}
                onOpenTimetable={() => {
                  setSettingsSection("timetable");
                  setView("settings");
                }}
              />
            )}
            {view === "scoreboard" && <ScoreboardView />}
            {view === "shutdown" && (
              <ShutdownView
                state={shutdown.state}
                loadError={shutdown.error}
                unlogged={sessions.awaitingLog.length}
                onOpenLog={() => setView("focus")}
                onOpenReview={() => setView("review")}
                onOpenPlan={(date) => {
                  setPlanAt({ date });
                  setView("plan");
                }}
              />
            )}
            {view === "review" && (
              <ReviewView
                onOpenWeek={(date) => {
                  setPlanAt({ date, week: true });
                  setView("plan");
                }}
              />
            )}
            {view === "blocking" && <BlockingView />}
            {view === "settings" && (
              <SettingsView
                section={settingsSection}
                onSectionShown={() => setSettingsSection(undefined)}
              />
            )}
          </ErrorBoundary>
        </div>
      </main>
      {help && <KeyboardHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

/** Something to know that belongs to no page: above whichever you are on, until dismissed. */
function Notice({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  return (
    <div className="flex max-w-3xl items-baseline gap-4 px-10 pt-4">
      <p role="alert" className="text-alert my-3 wrap-anywhere">
        {children}
      </p>
      <LinkButton onClick={onDismiss}>Dismiss</LinkButton>
    </div>
  );
}
