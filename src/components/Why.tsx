import { useState } from "react";
import { SIZES, STRENGTH, UNTESTED, type Evidence } from "../lib/evidence";
import { Dialog } from "./Dialog";
import { LinkButton } from "./LinkButton";

/** The research behind a screen, for whoever asks: how sure it is, and what it doesn't show. */
export function Why({ evidence }: { evidence: Evidence }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <LinkButton aria-label="Why? The research behind this page" onClick={() => setOpen(true)}>
        Why?
      </LinkButton>
      {open && (
        <Dialog title={evidence.title} onClose={() => setOpen(false)}>
          {/* Selectable, to copy a source: the app opens no web pages. */}
          <div className="grid gap-6 select-text">
            {evidence.claims.map((c) => (
              <section key={c.practice} className="grid gap-1.5">
                <h3 className="font-medium">{c.practice}</h3>
                <p className="text-muted text-sm">{STRENGTH[c.strength]}</p>
                <p>{c.found}</p>
                <p>
                  <span className="text-muted">What it doesn&apos;t show:</span> {c.limits}
                </p>
                <p className="text-muted text-sm">
                  {c.sources.map((s) => `${s.cite}, doi.org/${s.doi}`).join(" · ")}
                </p>
              </section>
            ))}
            <p className="border-rule text-muted border-t pt-4 text-sm">
              {UNTESTED} {SIZES}
            </p>
          </div>
        </Dialog>
      )}
    </>
  );
}
