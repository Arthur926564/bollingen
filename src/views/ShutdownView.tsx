import { Checkbox } from "../components/Checkbox";
import { LinkButton } from "../components/LinkButton";
import type { ItemText } from "../bindings/ItemText";
import type { ShutdownState } from "../bindings/ShutdownState";
import { ErrorNote, Page } from "../components/Page";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { opensAgain } from "../lib/dates";
import { useDraft } from "../lib/drafts";
import { useSubmitKey } from "../lib/shortcuts";
import { useRun } from "../lib/useRun";
import { KIND_LABEL, clockLabel } from "../lib/timeline";
import { keyLabel } from "../lib/platform";

export function ShutdownView({
  state,
  loadError,
  unlogged,
  onOpenLog,
  onOpenPlan,
  onOpenReview,
}: {
  state: ShutdownState | undefined;
  /** Reading the state failed (the last one read stays on screen). */
  loadError?: string;
  /** Sessions that ended without a log, from any day. */
  unlogged: number;
  onOpenLog: () => void;
  onOpenPlan: (date: string) => void;
  onOpenReview: () => void;
}) {
  // The checklist being edited, null while it isn't; a kept draft opens the editor again.
  const editing = useDraft<ItemText[] | null>("checklist", null);
  const { error, run } = useRun();
  // While the checklist is being edited, the key saves it from its own form and does nothing else.
  useSubmitKey(() => state && !editing.value && run(api.shutdownComplete()));
  if (!state) return <ErrorNote message={loadError} />;
  const left = state.items.length - state.checked.length;

  return (
    <Page
      title="Shutdown"
      why={EVIDENCE.shutdown}
      actions={
        !editing.value && (
          <LinkButton
            onClick={() => editing.set(state.items.map(({ id, text }) => ({ id, text })))}
          >
            Edit checklist
          </LinkButton>
        )
      }
    >
      {editing.value ? (
        <ChecklistEditor
          items={editing.value}
          setItems={editing.set}
          // Saved or cancelled; still open if you typed more while it was being saved.
          onDone={() => editing.set((now) => (now === editing.value ? null : now))}
        />
      ) : (
        <form
          aria-label="Shutdown ritual"
          onSubmit={(e) => {
            e.preventDefault();
            run(api.shutdownComplete());
          }}
        >
          <ul className="grid gap-1">
            {state.items.map((item) => {
              const checked = state.checked.includes(item.id);
              return (
                <li key={item.id}>
                  <label className="hover:bg-wash/60 flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 transition-colors duration-150">
                    <Checkbox
                      className="accent-deep size-4"
                      checked={checked}
                      onChange={(next) => run(api.shutdownCheck(item.id, next))}
                    />
                    <span
                      className={`decoration-muted transition-colors duration-200 ${checked ? "text-muted line-through" : ""}`}
                    >
                      {item.text}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {state.items.length === 0 && (
            <p className="text-muted">
              Your checklist is empty. Add the steps that close your day.
            </p>
          )}

          {unlogged > 0 && (
            <p className="border-rule mt-8 border-t pt-6" data-testid="unlogged">
              {unlogged === 1 ? "One session isn't" : `${unlogged} sessions aren't`} logged yet, so{" "}
              {unlogged === 1 ? "its" : "their"} minutes don&apos;t count.{" "}
              <LinkButton tone="deep" onClick={onOpenLog}>
                {unlogged === 1 ? "Log it" : "Log them"}
              </LinkButton>
            </p>
          )}

          {state.reviewWaiting && (
            <p className="border-rule mt-8 border-t pt-6" data-testid="review-waiting">
              Today is the day of your weekly review.{" "}
              <LinkButton tone="deep" onClick={onOpenReview}>
                Do it first
              </LinkButton>
            </p>
          )}

          {state.openLoops.length > 0 && (
            <section
              className="border-rule mt-8 border-t pt-6"
              aria-labelledby="open-loops-heading"
              data-testid="open-loops"
            >
              <h2 id="open-loops-heading">Left open today</h2>
              <p className="text-muted mt-1 text-sm">
                Each with its next step: nothing to hold in mind tonight.
              </p>
              <ul className="mt-2 grid gap-1.5">
                {state.openLoops.map((l, i) => (
                  <li key={i}>
                    <span className="words">{l.intention}</span>
                    <span className="text-muted">: {l.nextStep}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="border-rule mt-8 border-t pt-6" aria-labelledby="tomorrow-heading">
            <div className="flex items-baseline justify-between">
              <h2 id="tomorrow-heading">Tomorrow</h2>
              <LinkButton onClick={() => onOpenPlan(state.tomorrowDate)}>
                Open in the planner
              </LinkButton>
            </div>
            <TomorrowList state={state} />
          </section>

          <ErrorNote message={error ?? loadError} />
          <p className="text-muted mt-8 text-sm">
            After this, Bollingen stays closed until {opensAgain(state)}.
          </p>
          <div className="mt-3 flex items-center gap-4">
            <button type="submit" className="btn btn-primary">
              Shutdown complete
            </button>
            <span className="text-muted text-sm">
              {left > 0 ? `${left} step${left === 1 ? "" : "s"} unticked · ` : ""}
              <kbd>{keyLabel("Ctrl")}</kbd> <kbd>Enter</kbd>
            </span>
          </div>
        </form>
      )}
    </Page>
  );
}

function TomorrowList({ state }: { state: ShutdownState }) {
  if (state.tomorrow.length === 0) {
    return <p className="text-muted mt-2">Nothing planned yet.</p>;
  }
  return (
    <ul className="mt-2 grid gap-1" data-testid="tomorrow">
      {state.tomorrow.map((b, i) => (
        // A weekly copy and an imported event may share a time and a title.
        <li key={`${i}-${b.startMin}-${b.title}`} className="grid grid-cols-[7rem_1fr_auto] gap-3">
          <span className="text-muted">
            {clockLabel(b.startMin)}–{clockLabel(b.endMin)}
          </span>
          <span>{b.title || "Untitled"}</span>
          <span className="text-muted text-sm">{KIND_LABEL[b.kind]}</span>
        </li>
      ))}
    </ul>
  );
}

function ChecklistEditor({
  items,
  setItems,
  onDone,
}: {
  items: ItemText[];
  setItems: (items: ItemText[]) => void;
  onDone: () => void;
}) {
  const { error, run } = useRun();
  const move = (i: number, by: number) => {
    const next = [...items];
    const [item] = next.splice(i, 1);
    if (item) next.splice(i + by, 0, item);
    setItems(next);
  };

  return (
    <form
      aria-label="Edit checklist"
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(api.shutdownSetItems(items).then(onDone));
      }}
    >
      {items.map((item, i) => (
        <div key={item.id ?? `new-${i}`} className="flex items-center gap-2">
          <input
            className="field"
            name={`item-${i}`}
            value={item.text}
            onChange={(e) =>
              setItems(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))
            }
          />
          <button
            type="button"
            className="btn px-2 py-1"
            aria-label="Move up"
            disabled={i === 0}
            onClick={() => move(i, -1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="btn px-2 py-1"
            aria-label="Move down"
            disabled={i === items.length - 1}
            onClick={() => move(i, 1)}
          >
            ↓
          </button>
          <button
            type="button"
            className="btn btn-danger px-2 py-1"
            aria-label="Remove"
            onClick={() => setItems(items.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <div>
        <button
          type="button"
          className="btn"
          onClick={() => setItems([...items, { id: undefined, text: "" }])}
        >
          Add step
        </button>
      </div>
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary">
          Save checklist
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
