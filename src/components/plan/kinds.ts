import type { BlockKind } from "../../bindings/BlockKind";

/** How a block of each kind looks, in the day and in the week. */
export const KIND_CLASS: Record<BlockKind, string> = {
  deep: "bg-deep text-on-deep",
  shallow: "bg-shallow text-ink",
  break: "bg-rest text-ink",
  admin: "bg-admin text-ink",
  commitment: "kind-commitment text-ink",
};

/** One that can't change any more. */
export const LOCKED_CLASS: Record<BlockKind, string> = {
  deep: "kind-locked [--kind:var(--deep)]",
  shallow: "kind-locked [--kind:var(--shallow)]",
  break: "kind-locked [--kind:var(--rest)]",
  admin: "kind-locked [--kind:var(--admin)]",
  commitment: "kind-commitment text-muted",
};
