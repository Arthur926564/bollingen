import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The text and background pairs the app uses, at WCAG AA's 4.5:1, in each palette (plan 4.7).
// `axe` checks the real pages in e2e; this fails in a second when a token changes.
const css = readFileSync(new URL("./index.css", import.meta.url), "utf8");

type Palette = Record<string, string>;
function palette(selector: string): Palette {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no ${selector} in index.css`);
  const body = css.slice(at, css.indexOf("}", at));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]),
  );
}

const light = palette('[data-theme="light"]');
const PALETTES: [string, Palette][] = [
  ["light", light],
  ["dark", { ...light, ...palette('[data-theme="dark"]') }],
  ["in a session", { ...light, ...palette('[data-depth="deep"]') }],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT = [
  ...["paper", "sheet", "wash"].flatMap((bg) => [
    ["ink", bg],
    ["muted", bg],
    ["alert", bg],
  ]),
  ["deep", "paper"],
  ["on-deep", "deep"],
  ...["shallow", "rest", "admin"].map((kind) => ["ink", kind]),
] as [string, string][];
/** `ink` or `muted` on a `share` of one token over another, as `color-mix` draws it. */
const MIXED: [string, string, number, string][] = [
  ...["deep", "shallow", "rest", "admin"].map(
    (kind): [string, string, number, string] => ["ink", kind, 0.28, "paper"], // .kind-locked
  ),
  ["muted", "ink", 0.09, "sheet"], // a locked .kind-commitment, on a stripe
];

describe.each(PALETTES)("contrast, %s", (_, tokens) => {
  const colour = (name: string) => rgb(tokens[name] ?? `no token ${name}`);

  it.each(TEXT)("%s on %s", (text, on) => {
    expect(contrast(colour(text), colour(on))).toBeGreaterThanOrEqual(4.5);
  });

  it("makes a day stand out more, the more was logged", () => {
    const steps = [0, 1, 2, 3, 4].map((n) => contrast(colour(`heat-${n}`), colour("paper")));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it.each(MIXED)("%s on %s at %f over %s", (text, over, share, under) => {
    const top = colour(over);
    const mixed = colour(under).map((v, i) => (top[i] ?? 0) * share + v * (1 - share));
    expect(contrast(colour(text), mixed)).toBeGreaterThanOrEqual(4.5);
  });
});
