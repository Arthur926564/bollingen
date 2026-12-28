import { useState } from "react";
import { api } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { Checkbox } from "../Checkbox";
import { ConfirmPanel } from "../ConfirmPanel";
import { StatusNote, type Status } from "../Status";

/** Saves a week as a file for another calendar: a copy, once (D68). In a wrapping row, the
 * question and the answer take a line of their own. */
export function WeekExport({
  date,
  hideTitles,
  onHideTitles,
}: {
  date: string;
  /** Kept by the page: for a shared calendar, the next week's titles are as private. */
  hideTitles: boolean;
  onHideTitles: (hide: boolean) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<Status>();
  const save = () => {
    setAsking(false);
    api.exportWeek(date, hideTitles).then(
      ({ blocks, path }) =>
        setStatus({
          ok: true,
          text: `Exported ${blocks} block${blocks === 1 ? "" : "s"} to ${path}`,
        }),
      (e: unknown) => setStatus({ ok: false, text: errorMessage(e) }),
    );
  };
  return (
    <>
      <button
        type="button"
        className="btn ml-auto px-2.5 py-1"
        onClick={() => {
          setStatus(undefined);
          setAsking(true);
        }}
      >
        Export week…
      </button>
      {asking && (
        <div className="max-w-xl basis-full">
          <ConfirmPanel
            label="Export this week"
            confirm="Export"
            onConfirm={save}
            onCancel={() => setAsking(false)}
          >
            <p>
              Saves a file for Google Calendar, Outlook and other calendars in your Downloads
              folder, with every block of this week that isn&apos;t over. What you imported from a
              calendar stays out.
            </p>
            <p className="text-muted">
              It is a copy: later changes here don&apos;t reach the other calendar, and importing
              the week again may double its events.
            </p>
            <label className="flex items-center gap-2">
              <Checkbox name="hideTitles" checked={hideTitles} onChange={onHideTitles} />
              Leave out the titles: “Deep work” instead of what it is about
            </label>
          </ConfirmPanel>
        </div>
      )}
      <StatusNote status={status} className="basis-full" testId="week-exported" />
    </>
  );
}
