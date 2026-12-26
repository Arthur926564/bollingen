import type { ReactNode } from "react";
import type { Evidence } from "../lib/evidence";
import { Why } from "./Why";

/** The id of the page's title. */
export const PAGE_TITLE = "page-title";

export function Page({
  title,
  actions,
  why,
  children,
}: {
  title: string;
  actions?: ReactNode;
  /** The research behind the page, for its "Why?". */
  why?: Evidence;
  children: ReactNode;
}) {
  return (
    <section className="max-w-3xl px-10 py-9">
      <header className="mb-7 flex items-baseline justify-between gap-4">
        <h1 id={PAGE_TITLE}>{title}</h1>
        <div className="flex gap-4">
          {actions}
          {why && <Why evidence={why} />}
        </div>
      </header>
      {children}
    </section>
  );
}

export function ErrorNote({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-alert my-3">
      {message}
    </p>
  );
}
