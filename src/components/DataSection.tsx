import { useState } from "react";
import { api } from "../lib/api";
import { clearDrafts } from "../lib/drafts";
import { errorMessage } from "../lib/errors";
import { ConfirmPanel } from "./ConfirmPanel";
import { StatusNote, type Status } from "./Status";

/** Export everything, or replace everything from an export. */
export function DataSection({ store = false }: { store?: boolean }) {
  const [status, setStatus] = useState<Status>();
  const [pending, setPending] = useState<{ name: string; content: string }>();
  const run = (p: Promise<string>) =>
    p.then(
      (text) => setStatus({ ok: true, text }),
      (e: unknown) => setStatus({ ok: false, text: errorMessage(e) }),
    );

  return (
    <section className="grid max-w-md gap-4" aria-labelledby="data-heading">
      <div>
        <h2 id="data-heading">Your data</h2>
        <p className="text-muted mt-1 text-sm">
          Exports go to your Downloads folder. JSON holds everything. To move to another computer,
          export it here and import it there: it replaces what is there. CSV gives one file per
          table for spreadsheets.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn"
          onClick={() => run(api.exportJson().then((p) => `Exported to ${p}`))}
        >
          Export JSON
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => run(api.exportCsv().then((p) => `Exported to ${p}`))}
        >
          Export CSV
        </button>
        <label className="btn">
          Import JSON…
          <input
            type="file"
            name="importFile"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setStatus(undefined);
              file.text().then(
                (content) => setPending({ name: file.name, content }),
                (e: unknown) =>
                  setStatus({ ok: false, text: `Couldn't read ${file.name}: ${errorMessage(e)}` }),
              );
            }}
          />
        </label>
      </div>
      {pending && (
        <ConfirmPanel
          key={pending.name}
          label="Confirm import"
          confirm="Replace my data"
          onConfirm={() => {
            const { content } = pending;
            setPending(undefined);
            run(
              api.importJson(content).then((r) => {
                clearDrafts();
                // The Store's copy keeps it where File Explorer doesn't show it under this path.
                const backup = store ? [] : [`Backup: ${r.backup}`];
                return [`Imported ${r.rows} records.`, ...backup, ...r.notes].join(" ");
              }),
            );
          }}
          onCancel={() => setPending(undefined)}
        >
          <p>
            Replace all your data with <strong>{pending.name}</strong>? Your current data is backed
            up first.
          </p>
        </ConfirmPanel>
      )}
      <StatusNote status={status} testId="data-status" className="text-sm break-all select-text" />
    </section>
  );
}
