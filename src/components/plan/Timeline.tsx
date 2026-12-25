import { useEffect, useRef, useState } from "react";
import type { BlockKind } from "../../bindings/BlockKind";
import type { DayPlan } from "../../bindings/DayPlan";
import type { Draft } from "../../bindings/Draft";
import {
  PX_PER_MIN,
  blockers,
  clockLabel,
  drawBlock,
  duration,
  layout,
  moveBlock,
  resizeBlock,
  snap,
  type Bounds,
} from "../../lib/timeline";
import { blockRef } from "../../lib/usePlan";

const KIND_CLASS: Record<BlockKind, string> = {
  deep: "bg-deep text-on-deep",
  shallow: "bg-shallow text-ink",
  break: "bg-rest text-ink",
  admin: "bg-admin text-ink",
  commitment: "kind-commitment text-ink",
};

const LOCKED_CLASS: Record<BlockKind, string> = {
  deep: "kind-locked [--kind:var(--deep)]",
  shallow: "kind-locked [--kind:var(--shallow)]",
  break: "kind-locked [--kind:var(--rest)]",
  admin: "kind-locked [--kind:var(--admin)]",
  commitment: "kind-commitment text-muted",
};

type Drag =
  | { mode: "create"; anchor: number }
  // The block itself is looked up at each step: an edit can land while it is dragged.
  | { mode: "move"; ref: string; origin: number }
  | { mode: "resize"; ref: string };

/** A block drawn just now is known by its client key until its first save gives it an id. */
const isBlock = (d: Draft, ref: string) => blockRef(d) === ref || d.key === ref;

export function Timeline({
  plan,
  drafts,
  selected,
  onSelect,
  onCommit,
}: {
  plan: DayPlan;
  drafts: Draft[];
  selected: string | undefined;
  onSelect: (ref: string | undefined) => void;
  /** New full list of blocks; `created` is the ref of a block drawn just now. */
  onCommit: (blocks: Draft[], created?: string) => void;
}) {
  const bounds: Bounds = { start: plan.windowStart, end: plan.windowEnd };
  const height = (bounds.end - bounds.start) * PX_PER_MIN;
  const area = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();
  const [preview, setPreview] = useState<Draft>();
  const locked = new Set(plan.blocks.filter((b) => b.locked).map((b) => b.id));
  const meta = new Map(plan.blocks.map((b) => [b.id, b]));

  // Bring the current time (or the morning) into view when a day opens.
  useEffect(() => {
    const scroller = area.current?.closest("main");
    const focus = plan.nowMin ?? Math.max(bounds.start, 8 * 60);
    scroller?.scrollTo({ top: Math.max(0, (focus - bounds.start - 90) * PX_PER_MIN) });
    // Only when the day changes, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.date]);

  const minAt = (clientY: number) => {
    const top = area.current?.getBoundingClientRect().top ?? 0;
    return Math.min(
      bounds.end,
      Math.max(bounds.start, snap(bounds.start + (clientY - top) / PX_PER_MIN)),
    );
  };
  // The blocks a moved or resized block stops at: commitments may overlap anything (D29).
  const othersThan = (ref: string, block: Draft) =>
    blockers(
      drafts.filter((d) => !isBlock(d, ref)),
      block,
    );

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // A field in the panel saves when left. Leave it first: selecting another block removes it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const target = e.target as HTMLElement;
    const blockEl = target.closest<HTMLElement>("[data-block]");
    const ref = blockEl?.dataset.block;
    const at = minAt(e.clientY);
    if (ref) {
      onSelect(ref);
      const block = drafts.find((d) => blockRef(d) === ref);
      if (!block || !plan.editable || locked.has(block.id ?? "")) return;
      const mode = target.closest("[data-handle]") ? "resize" : "move";
      setDrag(mode === "move" ? { mode, ref, origin: at } : { mode, ref });
    } else {
      onSelect(undefined);
      if (!plan.editable) return;
      setDrag({ mode: "create", anchor: at });
    }
    area.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const at = minAt(e.clientY);
    // A drawn block is deep: it stops at other blocks, not at commitments.
    if (drag.mode === "create")
      return setPreview(drawBlock(drag.anchor, at, blockers(drafts, { kind: "deep" }), bounds));
    const block = drafts.find((d) => isBlock(d, drag.ref));
    if (!block) return;
    const others = othersThan(drag.ref, block);
    if (drag.mode === "move") setPreview(moveBlock(block, at - drag.origin, others, bounds));
    if (drag.mode === "resize") setPreview(resizeBlock(block, at, others, bounds));
  };

  const onPointerUp = () => {
    if (drag && preview) {
      if (drag.mode === "create") {
        const created = { ...preview, key: crypto.randomUUID() };
        onCommit([...drafts, created], blockRef(created));
      } else {
        const { startMin, endMin } = preview;
        const block = drafts.find((d) => isBlock(d, drag.ref));
        if (block && (block.startMin !== startMin || block.endMin !== endMin))
          onCommit(drafts.map((d) => (d === block ? { ...d, startMin, endMin } : d)));
      }
    }
    setDrag(undefined);
    setPreview(undefined);
  };

  const y = (min: number) => (min - bounds.start) * PX_PER_MIN;
  const hours = [];
  for (let h = Math.ceil(bounds.start / 60); h * 60 <= bounds.end; h++) hours.push(h * 60);
  const shown = drafts
    .filter((d) => !(drag && drag.mode !== "create" && isBlock(d, drag.ref) && preview))
    .concat(preview && drag?.mode !== "create" ? [preview] : []);
  // Overlapping blocks (a commitment and what it overlaps) share the width side by side.
  const columns = layout(shown, blockRef);

  return (
    <div className="grid grid-cols-[3.5rem_1fr] select-none">
      <div className="relative" style={{ height }} aria-hidden>
        {hours.map((m) => (
          <span
            key={m}
            className="text-muted absolute right-3 -translate-y-1/2 text-xs"
            style={{ top: y(m) }}
          >
            {clockLabel(m)}
          </span>
        ))}
      </div>
      <div
        ref={area}
        data-testid="timeline"
        className={`border-rule relative border-l ${plan.editable ? "cursor-crosshair" : ""}`}
        style={{ height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          setDrag(undefined);
          setPreview(undefined);
        }}
      >
        {hours.map((m) => (
          <div
            key={m}
            className="border-rule/70 absolute inset-x-0 border-t"
            style={{ top: y(m) }}
          />
        ))}
        {plan.replanFrom !== null && (
          <div
            className="bg-rule/35 absolute inset-x-0 top-0"
            style={{ height: y(plan.replanFrom) }}
            aria-hidden
          />
        )}
        {shown.map((d) => {
          const ref = blockRef(d);
          const info = d.id ? meta.get(d.id) : undefined;
          const isLocked = info?.locked ?? false;
          const isSelected = ref === selected;
          const h = duration(d) * PX_PER_MIN;
          // One line, in the middle; 15 minutes (18px) hold only the smaller size.
          const oneLine = h < 50;
          const size = h < 24 ? "text-xs leading-4" : "text-sm leading-5";
          const sessions = info?.sessions ?? [];
          const { col, cols } = columns.get(ref) ?? { col: 0, cols: 1 };
          const logged = sessions.reduce((sum, s) => sum + (s.loggedMinutes ?? 0), 0);
          return (
            <div
              key={ref}
              data-block={ref}
              data-kind={d.kind}
              data-recurring={d.recurringId ? "" : undefined}
              data-event={d.eventId ? "" : undefined}
              aria-current={isSelected || undefined}
              data-locked={isLocked ? "" : undefined}
              className={`absolute overflow-hidden rounded-md px-2.5 transition-[box-shadow,filter] duration-150 hover:brightness-[1.04] ${isLocked ? LOCKED_CLASS[d.kind] : `cursor-grab ${KIND_CLASS[d.kind]}`} ${isSelected ? "ring-ink ring-offset-paper ring-2 ring-offset-2" : ""}`}
              style={{
                top: y(d.startMin) + 1,
                height: h - 2,
                // Inset 0.5rem each side, as one column; columns 4px apart.
                left: `calc(0.5rem + (100% - 1rem) * ${col / cols})`,
                width: `calc((100% - 1rem) / ${cols} - ${cols > 1 ? 4 : 0}px)`,
              }}
            >
              <div
                className={`flex gap-x-2 ${oneLine ? `h-full items-center ${size}` : "flex-col py-1.5"}`}
              >
                <span className="min-w-0 truncate font-medium">
                  {d.recurringId && (
                    <span title="Repeats weekly" aria-label="Repeats weekly" className="mr-1.5">
                      ↻
                    </span>
                  )}
                  {d.eventId && (
                    <span
                      title="From your timetable"
                      aria-label="From your timetable"
                      className="mr-1.5"
                    >
                      ▦
                    </span>
                  )}
                  {d.title || "Untitled"}
                </span>
                <span className={`shrink-0 ${oneLine ? "" : "text-sm"}`}>
                  {clockLabel(d.startMin)}–{clockLabel(d.endMin)}
                  {sessions.some((s) => s.status === "running" || s.status === "paused")
                    ? " · in session"
                    : logged > 0
                      ? ` · ${logged} min logged`
                      : ""}
                </span>
              </div>
              {plan.editable && !isLocked && (
                // At most a third: the rest of a short block is for moving it.
                <div
                  data-handle
                  className="absolute inset-x-0 bottom-0 h-2 max-h-1/3 cursor-ns-resize"
                />
              )}
            </div>
          );
        })}
        {preview && drag?.mode === "create" && (
          <div
            className="border-deep bg-wash/80 absolute right-2 left-2 rounded-md border-2 border-dashed px-2.5 py-1 text-sm"
            style={{ top: y(preview.startMin), height: duration(preview) * PX_PER_MIN }}
          >
            {clockLabel(preview.startMin)}–{clockLabel(preview.endMin)}
          </div>
        )}
        {plan.nowMin !== null && plan.nowMin >= bounds.start && plan.nowMin <= bounds.end && (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-alert"
            style={{ top: y(plan.nowMin) }}
            data-testid="now-line"
          >
            <span className="bg-alert absolute -top-[5px] -left-[5px] size-2 rounded-full" />
          </div>
        )}
      </div>
    </div>
  );
}
