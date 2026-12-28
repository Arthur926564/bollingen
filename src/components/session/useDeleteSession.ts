import { useRef } from "react";
import type { NewSession } from "../../bindings/NewSession";
import type { Session } from "../../bindings/Session";
import { api } from "../../lib/api";
import { dropDraft, keepDraft, keptDraft } from "../../lib/drafts";
import { focusHeading } from "../../lib/nav";
import { useRun } from "../../lib/useRun";
import { SESSION_UNDO_MS, useUndo } from "../UndoNote";
import { START_DRAFT } from "./StartForm";

/** After a delete, the next session's Delete may be under the pointer: a double click's second
 * press must not take that one too, whose undo would replace the first's. */
const SECOND_PRESS_MS = 500;

interface Offer {
  session: Session;
  heading: string;
  /** What the start form was filled in with. */
  filled: Partial<NewSession> | undefined;
}

/**
 * A session deleted before it was logged was often right but for its length or a word: back into
 * the start form with it, if nothing is typed there. One started from a block starts there again.
 */
function refill(s: Session): Partial<NewSession> | undefined {
  if (s.loggedAt !== null || s.planBlockKey !== null) return undefined;
  const typed = keptDraft<Partial<NewSession>>(START_DRAFT);
  if (typed && [typed.intention, typed.location, typed.rules].some((t) => t?.trim()))
    return undefined;
  const { intention, location, rules, plannedMinutes } = s;
  const filled = { intention, location, rules, plannedMinutes };
  keepDraft(START_DRAFT, filled);
  return filled;
}

/**
 * Deleting a session, and taking that back (D60). Held by `App`: a look at another page must not
 * lose the only way to get a session back.
 */
export function useDeleteSession(sessionOpen: boolean) {
  // Offered at the press, not at the answer: the pages hear of the delete before it, and the start
  // form that then appears must already know.
  const { deleted, offer, forget } = useUndo<Offer>(SESSION_UNDO_MS);
  const { error, setError, run } = useRun();
  // The latest delete, and when it was done: until then, no other. Not by the clock on the wall,
  // which can be set back.
  const last = useRef<{ call: Promise<unknown>; doneAt: number }>(undefined);
  // Moved on: a note left over would come back with this session's log.
  if (sessionOpen && deleted) forget();

  /** Whether it was deleted: a second press isn't heard. `heading`: the id of the one that takes
   * the focus, as the button pressed goes. */
  const remove = async (session: Session, heading: string): Promise<boolean> => {
    if (last.current && performance.now() - last.current.doneAt < SECOND_PRESS_MS) return false;
    const mine = { call: api.deleteSession(session.id), doneAt: Infinity };
    last.current = mine;
    const offered = { session, heading, filled: refill(session) };
    offer(offered);
    setError(undefined);
    try {
      await mine.call;
    } catch (e) {
      last.current = undefined;
      dropDraft(START_DRAFT, offered.filled);
      forget(offered);
      throw e;
    }
    mine.doneAt = performance.now();
    focusHeading(heading);
    return true;
  };

  const putBack = () => {
    if (!deleted) return;
    // After the delete: before it, there would be nothing to restore.
    const restored = Promise.resolve(last.current?.call)
      .then(() => api.restoreSession(deleted.session.id))
      .then(() => {
        dropDraft(START_DRAFT, deleted.filled);
        forget(deleted);
        focusHeading(deleted.heading);
      });
    // Refused: the note stays, to try again.
    void run(restored);
  };

  return {
    remove,
    putBack,
    /** Its time may have gone to another since. */
    forget: () => forget(),
    /** The session that can still be put back. */
    deleted: deleted?.session,
    /** Why it couldn't be, for as long as that matters. */
    error: deleted && error,
  };
}
