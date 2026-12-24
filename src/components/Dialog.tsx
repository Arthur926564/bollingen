import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

/** A modal dialog with a title and a Close button: the page behind it is inert until it closes. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // Closed before it leaves the page, so the browser gives the focus back.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="help-dialog bg-sheet text-ink border-rule m-auto max-h-[85vh] w-[36rem] overflow-y-auto rounded-lg border p-6 shadow-lg"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The dialog fills its box, so a click on the element itself is on the backdrop or its edge.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mb-4 flex items-baseline justify-between">
        <h2 id={heading} className="text-lg">
          {title}
        </h2>
        <button type="button" className="btn px-2.5 py-1 text-sm" onClick={onClose}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      {children}
    </dialog>
  );
}
