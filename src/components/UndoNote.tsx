import { useCallback, useEffect, useState } from "react";
import { keyLabel } from "../lib/platform";
import { useShortcuts } from "../lib/shortcuts";

/** How long a delete, or a move the app suggested, can be undone (the owner's Q8). */
export const UNDO_MS = 8000;
/** A session holds notes nobody can write again, and no other screen brings it back (D60). */
export const SESSION_UNDO_MS = 30_000;

/** What was deleted last, for as long as it can be undone. */
export function useUndo<T>(ms = UNDO_MS) {
  const [deleted, setDeleted] = useState<T>();
  useEffect(() => {
    if (deleted === undefined) return;
    const id = setTimeout(() => setDeleted(undefined), ms);
    return () => clearTimeout(id);
  }, [deleted, ms]);
  /** With `only`: unless something else has been deleted since. */
  const forget = useCallback(
    (only?: T) => setDeleted((now) => (only === undefined || now === only ? undefined : now)),
    [],
  );
  return { deleted, offer: setDeleted as (what: T) => void, forget };
}

/** "Deleted “Write chapter 3”. Undo", at the foot of the window; Ctrl Z too. */
export function UndoNote({
  title,
  did = "Deleted",
  untitled = "the block",
  detail,
  onUndo,
}: {
  title: string | undefined;
  did?: "Deleted" | "Moved";
  /** What to call one without a title. */
  untitled?: string;
  /** What tells it from others with the same title: never cut off. */
  detail?: string;
  onUndo: () => void;
}) {
  const shown = title !== undefined;
  useShortcuts("undo", { undo: () => (shown ? onUndo() : false) });
  return (
    // The live region is always there, so a screen reader announces what appears in it.
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center"
    >
      {shown && (
        <p
          className="bg-sheet border-rule view-in pointer-events-auto flex max-w-xl items-center gap-3 rounded-md border py-2 pr-2 pl-4 shadow-lg"
          data-testid="undo"
        >
          <span className="truncate">
            {did} {title ? `“${title}”` : untitled}
            {!detail && "."}
          </span>
          {/* The space is for a screen reader: here it takes no room. */}
          {detail && " "}
          {detail && <span className="text-muted -ml-1.5 shrink-0">({detail})</span>}
          <button type="button" className="btn shrink-0 px-2.5 py-1" onClick={onUndo}>
            Undo <kbd>{keyLabel("Ctrl Z")}</kbd>
          </button>
        </p>
      )}
    </div>
  );
}
