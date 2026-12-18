import { Component, type ErrorInfo, type ReactNode } from "react";
import { errorMessage } from "../lib/errors";

/**
 * A screen that throws while drawing shows what went wrong and a way back, instead of
 * leaving the window blank (plan 2.8). The rest of the app (the sidebar, a running
 * session's timer in the tray) keeps working. Remounted with a new `key` to start over.
 */
export class ErrorBoundary extends Component<
  {
    children: ReactNode;
    /** The mini window: one line. */
    compact?: boolean;
    /** Around one page, with the sidebar still there. */
    page?: boolean;
  },
  { error?: string }
> {
  state: { error?: string } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: errorMessage(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(errorMessage(error), info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (error === undefined) return this.props.children;
    if (this.props.compact) {
      return (
        // The mini window is only ever hidden, never closed: a click reloads it.
        <button
          type="button"
          role="alert"
          className="text-alert block h-full w-full cursor-pointer truncate px-3 text-left text-sm"
          title={`${error}. Click to reload.`}
          onClick={() => window.location.reload()}
        >
          Something went wrong: {error}. Click to reload.
        </button>
      );
    }
    return (
      <div role="alert" className="max-w-xl px-12 py-12">
        <p className="text-2xl font-light">
          {this.props.page ? "This page stopped working." : "Bollingen stopped working."}
        </p>
        <p className="text-alert mt-3 break-words">{error}</p>
        <p className="text-muted mt-3">
          {this.props.page
            ? "Try again, or open another page from the sidebar."
            : "Reloading starts the window afresh; a running session keeps running."}
        </p>
        <button
          type="button"
          className="btn mt-6"
          onClick={() =>
            this.props.page ? this.setState({ error: undefined }) : window.location.reload()
          }
        >
          {this.props.page ? "Try again" : "Reload"}
        </button>
      </div>
    );
  }
}
