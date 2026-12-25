import { useCallback, useEffect, useRef, useState } from "react";
import type { DayPlan } from "../bindings/DayPlan";
import type { Draft } from "../bindings/Draft";
import type { PlanBlock } from "../bindings/PlanBlock";
import { api } from "./api";
import { errorMessage } from "./errors";
import { longDate } from "./dates";
import { useChanged } from "./useChanged";
import { useEveryMinute } from "./useEveryMinute";
import { useWhenFree } from "./useWhenFree";

export const blockRef = (b: { id?: string | null; key?: string | null }) => b.id ?? b.key ?? "";

export const toDraft = (b: PlanBlock): Draft => ({
  id: b.id,
  key: b.key,
  kind: b.kind,
  title: b.title,
  startMin: b.startMin,
  endMin: b.endMin,
  recurringId: b.recurringId ?? undefined,
  eventId: b.eventId ?? undefined,
});

const bare = (why: string) => why.replace(/\.$/, "");
const notSaved = (day: string, why: string) =>
  `Your last change to ${longDate(day)} wasn't saved. ${why}`;

/**
 * A day's plan with optimistic edits: the screen updates first, the backend confirms.
 * Saves are serialised and always send the latest state; reloads that arrive while a
 * save is pending are ignored so they cannot undo newer edits. A save sends the whole day, so
 * undoing a delete goes through the same queue. A save refused once you have left the page is
 * told to `onLost`: there is no longer a page to say it.
 */
export function usePlan(
  date: string | undefined,
  revision: number | undefined,
  onLost: (message: string) => void,
) {
  const [plan, setPlan] = useState<DayPlan>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string>();
  /** Reading the plan failed; gone as soon as a read succeeds. */
  const [loadError, setLoadError] = useState<string>();
  const pending = useRef<{ date: string; blocks: Draft[] }>(undefined);
  /** Deleted blocks to bring back, before the next save: that save lists them again. */
  const restoring = useRef<{ date: string; id: string }[]>([]);
  const saving = useRef(false);
  /** The save under way or last done. Tells whoever waits for it what was refused, if you had
   * left that day by then. */
  const flushing = useRef<Promise<string | undefined>>(undefined);
  /** Why the last save failed, until you edit again or have been told by `saved`. */
  const unsaved = useRef<string>(undefined);

  // The newest load: an answer about a day you have left since never replaces this one's.
  const newest = useRef(0);
  /** The day on screen, and the one asked for: "today" becomes another day overnight. */
  const shown = useRef<{ asked: string | undefined; date: string }>(undefined);
  const whenFree = useWhenFree();
  const reloadShown = useRef(() => {});
  const reload = useCallback(() => {
    const mine = ++newest.current;
    api.loadPlan(date, revision).then(
      (p) => {
        if (mine !== newest.current) return;
        setLoadError(undefined);
        const before = shown.current;
        const newDay = before && before.asked === date && before.date !== p.date;
        const wait = newDay ? whenFree() : undefined;
        if (wait) return void wait.then(() => mine === newest.current && reloadShown.current());
        if (saving.current || pending.current) return;
        if (newDay && unsaved.current) {
          unsaved.current = undefined;
          setError(
            `${longDate(before.date)} ended before your last change was saved, so that change is lost.`,
          );
        }
        shown.current = { asked: date, date: p.date };
        setPlan(p);
        setDrafts(p.blocks.map(toDraft));
      },
      (e: unknown) => {
        if (mine === newest.current) setLoadError(errorMessage(e));
      },
    );
  }, [date, revision, whenFree]);

  // A save that ends after you changed day reloads the day on screen, not its own.
  useEffect(() => {
    reloadShown.current = reload;
    // Its message is still on screen: on another day it has to say which one it was about.
    const before = shown.current;
    if (unsaved.current && before && before.asked !== date)
      setError(notSaved(before.date, unsaved.current));
    unsaved.current = undefined;
    reload();
  }, [reload, date]);
  useChanged(["plan", "sessions", "settings"], reload);
  useEveryMinute(reload);

  /** Where you are when a save ends: this day's page, another day's, or no longer in Plan. */
  const now = useRef({ page: false, date, onLost });
  useEffect(() => {
    now.current = { page: true, date, onLost };
    return () => {
      now.current.page = false;
    };
  }, [date, onLost]);

  // Refused just before you leave: its message goes with the page, perhaps before you saw it.
  useEffect(
    () => () => {
      if (unsaved.current && shown.current)
        now.current.onLost(notSaved(shown.current.date, unsaved.current));
      unsaved.current = undefined;
    },
    [],
  );

  const flush = useCallback(async (): Promise<string | undefined> => {
    if (saving.current) return flushing.current;
    saving.current = true;
    let day = "";
    let elsewhere: string | undefined;
    try {
      while (restoring.current.length > 0 || pending.current) {
        const restore = restoring.current.shift();
        if (restore) {
          day = restore.date;
          await api.restoreBlock(restore.date, restore.id);
          continue;
        }
        const next = pending.current;
        pending.current = undefined;
        if (!next) continue;
        day = next.date;
        await api.savePlan(next.date, next.blocks);
      }
    } catch (e: unknown) {
      pending.current = undefined;
      restoring.current = [];
      const why = errorMessage(e);
      const { page, date: asked } = now.current;
      if (page && asked === shown.current?.asked) {
        unsaved.current = why;
        setError(why);
      } else {
        // You have left that day, or the page: say which day it was about.
        const message = notSaved(day, why);
        elsewhere = `Your last change to ${longDate(day)} wasn't saved (${bare(why)}), so nothing was done.`;
        // Only for what waits already: the day you are on now has nothing unsaved.
        flushing.current = undefined;
        if (page) setError(message);
        else now.current.onLost(message);
      }
    } finally {
      saving.current = false;
    }
    reloadShown.current();
    return elsewhere;
  }, []);

  const commit = useCallback(
    (next: Draft[]) => {
      if (!plan) return;
      setDrafts(next);
      setError(undefined);
      unsaved.current = undefined;
      pending.current = { date: plan.date, blocks: next };
      flushing.current = flush();
    },
    [plan, flush],
  );

  /** Undo deleting `block` from the day on screen. */
  const restore = useCallback(
    (block: Draft) => {
      // Still listed if deleting it failed.
      const next = [...drafts.filter((d) => blockRef(d) !== blockRef(block)), block];
      // Never saved, so there is no row to bring back.
      if (!plan || !block.id) return commit(next);
      setDrafts(next);
      setError(undefined);
      unsaved.current = undefined;
      // The row comes back as it was last saved. This save after it adds the edits a delete
      // overtook in the queue, and replaces a waiting save that would delete it again.
      pending.current = { date: plan.date, blocks: next };
      restoring.current.push({ date: plan.date, id: block.id });
      flushing.current = flush();
    },
    [plan, drafts, commit, flush],
  );

  /** Resolves once every edit made so far has reached the backend. Rejects, once, if the last
   * was refused: what follows would work from something else than you just typed. */
  const saved = useCallback(async () => {
    const elsewhere = await flushing.current;
    if (elsewhere) throw new Error(elsewhere);
    const why = unsaved.current && bare(unsaved.current);
    unsaved.current = undefined;
    if (why)
      throw new Error(
        `Your last change${shown.current ? ` to ${longDate(shown.current.date)}` : ""} wasn't saved (${why}), so nothing was done. Try again to go on without it.`,
      );
  }, []);

  return { plan, drafts, error: error ?? loadError, setError, commit, restore, saved };
}
