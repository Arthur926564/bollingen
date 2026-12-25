// Rows for a test database, written by the core itself (crates/core/examples/bollingen-seed.rs).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { iso, now } from "./clock.mjs";
import { appPid } from "./harness.mjs";

const SEED = resolve(
  import.meta.dirname,
  `../target/release/examples/bollingen-seed${process.platform === "win32" ? ".exe" : ""}`,
);

/** `{ table: [row] }`: columns in camelCase; what a row leaves out has a default. */
export function seedRows(dataDir, tables) {
  // The app expects to be the only one writing: it would find its database locked.
  if (appPid(dataDir)) throw new Error("quit the app before seeding its database");
  execFileSync(SEED, [join(dataDir, "deepwork.db"), String(now())], {
    input: JSON.stringify(tables),
    timeout: 10_000,
  });
}

/**
 * Logged, completed sessions. `days` maps a UTC-midnight day to logged minutes, or is a list
 * of `{ day, minutes, quality, intention, accomplished, notes, planned, timer, blockKey, status, nextStep }`:
 * `planned` and `timer` (minutes) default to `minutes`.
 */
export function seedSessions(dataDir, days) {
  const rows = days instanceof Map ? [...days].map(([day, minutes]) => ({ day, minutes })) : days;
  const sessions = rows.map((row) => {
    const { day, minutes, planned = minutes, timer = minutes } = row;
    const start = day + 9 * 3_600_000;
    const end = start + Math.max(minutes, timer) * 60_000;
    return {
      createdAt: start,
      updatedAt: end,
      intention: row.intention ?? "Seeded work",
      plannedMinutes: planned,
      localDate: iso(day),
      startedAt: start,
      endedAt: end,
      status: row.status ?? "completed",
      lastSeenAt: end,
      focusedMs: timer * 60_000,
      loggedAt: end,
      loggedMinutes: minutes,
      quality: row.quality ?? 4,
      distractionNotes: row.notes ?? "",
      accomplished: row.accomplished ?? "",
      planBlockKey: row.blockKey ?? null,
      nextStep: row.nextStep ?? "",
    };
  });
  seedRows(dataDir, { sessions });
}

/** Distractions at local `hour` on each UTC-midnight `day`. */
export function seedDistractions(dataDir, entries) {
  const distractions = entries.map(({ day, hour }) => {
    const d = new Date(day);
    const at = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour).getTime();
    return { createdAt: at, updatedAt: at, occurredAt: at, localDate: iso(day) };
  });
  seedRows(dataDir, { distractions });
}

/**
 * A day's plan as revisions: `[{ replanFrom, blocks: [{ key, kind, title, start, end }] }]`,
 * times in minutes after local midnight.
 */
export function seedPlan(dataDir, date, revisions) {
  const rows = revisions.map(({ replanFrom = null, blocks }, i) => ({
    revision: { id: randomUUID(), localDate: date, number: i + 1, replanFrom },
    blocks,
  }));
  seedRows(dataDir, {
    plan_revisions: rows.map((r) => r.revision),
    plan_blocks: rows.flatMap(({ revision, blocks }) =>
      blocks.map((b) => ({
        revisionId: revision.id,
        key: b.key ?? randomUUID(),
        kind: b.kind,
        title: b.title,
        startMin: b.start,
        endMin: b.end,
      })),
    ),
  });
}
