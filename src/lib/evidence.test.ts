import { describe, expect, it } from "vitest";
import { EVIDENCE, SIZES, STRENGTH, UNTESTED, type Evidence } from "./evidence";

const pages = Object.values(EVIDENCE) as Evidence[];

/** The page for people who haven't installed the app, written from the same list. */
function markdown(): string {
  const claims = ({ title, claims }: Evidence) =>
    [
      `## ${title}`,
      ...claims.flatMap((c) => [
        `### ${c.practice}`,
        `**${STRENGTH[c.strength]}**`,
        c.found,
        `_What it doesn't show:_ ${c.limits}`,
        `Sources: ${c.sources.map((s) => `[${s.cite}](https://doi.org/${s.doi})`).join(" · ")}`,
      ]),
    ].join("\n\n");
  return [
    "<!-- Written by src/lib/evidence.test.ts from src/lib/evidence.ts: edit that, then run `npx vitest run -u evidence`. -->",
    "# What the research says",
    "Each practice in Bollingen, what studies found about it, how sure they let us be, and what they don't show. In the app, **Why?** on every screen but Settings shows the same.",
    UNTESTED,
    SIZES,
    ...pages.map(claims),
    "The longer reviews behind this page, with everything that was read and what could not be checked, are in [research/](research/README.md).",
  ]
    .join("\n\n")
    .concat("\n");
}

describe("the evidence shown", () => {
  it("never makes a claim without its limits and a source", () => {
    for (const c of pages.flatMap((p) => p.claims)) {
      expect(c.limits, c.practice).not.toBe("");
      expect(c.sources.length, c.practice).toBeGreaterThan(0);
      for (const s of c.sources) expect(s.doi).toMatch(/^10\.\d{4,}\/\S+$/);
    }
  });

  it("never says that something is proven", () => {
    expect(markdown()).not.toMatch(/proven|scientifically|science-based|guarantee/i);
  });

  it("is the same in docs/evidence.md", async () => {
    await expect(markdown()).toMatchFileSnapshot("../../docs/evidence.md");
  });
});
