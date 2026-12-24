import { useCallback, useEffect, useRef, useState } from "react";
import type { DayPlan } from "../bindings/DayPlan";
import type { Draft } from "../bindings/Draft";
import type { PlanBlock } from "../bindings/PlanBlock";
import { api } from "./api";
import { errorMessage } from "./errors";
import { useChanged } from "./useChanged";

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

/**
 * A day's plan with optimistic edits: the screen updates first, the backend confirms.
 * Saves are serialised and always send the latest state; reloads that arrive while a
 * save is pending are ignored so they cannot undo newer edits. A save sends the whole day, so
 * undoing a delete goes through the same queue.
 */
export function usePlan(date: string | undefined, revision: number | undefined) {
  const [plan, setPlan] = useState<DayPlan>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string>();
  const pending = useRef<{ date: string; blocks: Draft[] }>(undefined);
  /** Deleted blocks to bring back, before the next save: that save lists them again. */
  const restoring = useRef<{ date: string; id: string }[]>([]);
  const saving = useRef(false);
  const flushing = useRef<Promise<void>>(undefined);

  // The newest load: an answer about a day you have left since never replaces this one's.
  const newest = useRef(0);
  const reload = useCallback(() => {
    const mine = ++newest.current;
    api.loadPlan(date, revision).then(
      (p) => {
        if (mine !== newest.current || saving.current || pending.current) return;
        setPlan(p);
        setDrafts(p.blocks.map(toDraft));
      },
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [date, revision]);

  // A save that ends after you changed day reloads the day on screen, not its own.
  const reloadShown = useRef(reload);
  useEffect(() => {
    reloadShown.current = reload;
    reload();
  }, [reload]);
  useChanged(["plan", "sessions", "settings"], reload);

  const flush = useCallback(async () => {
    if (saving.current) return flushing.current;
    saving.current = true;
    try {
      while (restoring.current.length > 0 || pending.current) {
        const restore = restoring.current.shift();
        if (restore) {
          await api.restoreBlock(restore.date, restore.id);
          continue;
        }
        const next = pending.current;
        pending.current = undefined;
        if (next) await api.savePlan(next.date, next.blocks);
      }
    } catch (e: unknown) {
      pending.current = undefined;
      restoring.current = [];
      setError(errorMessage(e));
    } finally {
      saving.current = false;
    }
    reloadShown.current();
  }, []);

  const commit = useCallback(
    (next: Draft[]) => {
      if (!plan) return;
      setDrafts(next);
      setError(undefined);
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
      // The row comes back as it was last saved. This save after it adds the edits a delete
      // overtook in the queue, and replaces a waiting save that would delete it again.
      pending.current = { date: plan.date, blocks: next };
      restoring.current.push({ date: plan.date, id: block.id });
      flushing.current = flush();
    },
    [plan, drafts, commit, flush],
  );

  /** Resolves once every edit made so far has reached the backend. */
  const saved = useCallback(async () => {
    await flushing.current;
  }, []);

  return { plan, drafts, error, setError, commit, restore, saved };
}
