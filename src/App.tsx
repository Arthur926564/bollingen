import { useEffect, useState } from "react";
import { VIEWS, leaveField, type ViewId } from "./lib/nav";
import { useAppShortcuts } from "./lib/shortcuts";
import { api } from "./lib/api";
import { useQuery } from "./lib/useQuery";
import { useSessionState } from "./lib/useSessionState";
import { Calm } from "./components/Calm";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LinkButton } from "./components/LinkButton";
import { ErrorNote } from "./components/Page";
import { Mark } from "./components/Mark";
import { SessionChip } from "./components/session/SessionChip";
import { KeyboardHelp } from "./components/KeyboardHelp";
import { useShutdown } from "./lib/useShutdown";
import { useTheme } from "./lib/theme";
import { BlockingView } from "./views/BlockingView";
import { Focus } from "./views/Focus";
import { ReviewView } from "./views/ReviewView";
import { ShutdownView } from "./views/ShutdownView";
import { PlanView } from "./views/PlanView";
import { ScoreboardView } from "./views/ScoreboardView";
import { SettingsView } from "./views/SettingsView";
import { keyLabel } from "./lib/platform";

export function App() {
  const [view, setView] = useState<ViewId>("focus");
  const [leftAlone, setLeftAlone] = useState<string[]>([]);
  // A change to the plan that was refused once you had left it: said on the page you went to.
  const [lost, setLost] = useState<string>();
  const sessions = useSessionState();
  const shutdown = useShutdown();
  // Only labels a dev build: if it fails, Settings says so (it reads it too).
  const info = useQuery(api.appInfo);
  useTheme();
  const [planDate, setPlanDate] = useState<string>();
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
    if (next === "plan") setPlanDate(undefined);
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
        {lost && (
          <div className="flex max-w-3xl items-baseline gap-4 px-10 pt-4">
            <ErrorNote message={lost} />
            <LinkButton onClick={() => setLost(undefined)}>Dismiss</LinkButton>
          </div>
        )}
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
                requests={{
                  startSignal,
                  endRequested: endRequested && deep,
                  clearEndRequest: () => setEndRequested(false),
                }}
              />
            )}
            {view === "plan" && (
              <PlanView
                key={planDate ?? "today"}
                initialDate={planDate}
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
                onOpenPlan={(date) => {
                  setPlanDate(date);
                  setView("plan");
                }}
              />
            )}
            {view === "review" && <ReviewView />}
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
