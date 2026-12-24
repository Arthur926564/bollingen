// Draws a day as a dive: the line goes down for as long as nothing interrupts it. Every frame,
// moving ones too, is computed from the day as it stands, so the picture is never wrong.
import { DAY, clock, dives, length } from "./day.js";

const still = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t);
/** Room above the water for what interrupts, and the depth that fits below, in minutes. */
const SKY = 46;
const DEEPEST = 228;

export class Sea {
  /**
   * `lengths`: of each interruption, in minutes. `state.at` says where they are, `need` how long a
   * session is, `guide` how visible its depth is (0–1), `until` up to when the day is drawn.
   */
  constructor(svg, { lengths, bars, state, onCount }) {
    Object.assign(this, { svg, lengths, bars, state, onCount, splash: 0, run: 0 });
    new ResizeObserver(() => this.draw()).observe(svg);
  }

  /** Move to `target` in `ms`. A later call takes over from wherever this one got to. */
  to(target, ms) {
    const run = ++this.run;
    const from = this.state;
    const goal = { ...from, ...target };
    if (still.matches || ms === 0) {
      this.state = goal;
      this.splash = 0;
      this.draw();
      return Promise.resolve(true);
    }
    // The day passes at an even pace; everything else starts and lands softly.
    const linear = goal.until !== from.until;
    return new Promise((done) => {
      let began;
      const frame = (now) => {
        if (run !== this.run) return done(false);
        began ??= now;
        const t = Math.min(1, (now - began) / ms);
        const k = linear ? t : ease(t);
        this.state = Object.fromEntries(
          Object.keys(goal).map((key) => [key, mix(from[key], goal[key], k)]),
        );
        // The water is stirred while things move, then settles.
        this.splash = linear ? 0 : Math.sin(Math.PI * t) * 5;
        this.phase = now / 160;
        this.draw();
        if (t < 1) requestAnimationFrame(frame);
        else done(true);
      };
      requestAnimationFrame(frame);
    });
  }

  draw() {
    const { width: w, height: h } = this.svg.getBoundingClientRect();
    if (!w) return;
    const { at, need, guide, until } = this.state;
    const x = (min) => (min / DAY) * w;
    const wave = (px) => SKY + Math.sin(px / 38 - (this.phase ?? 0)) * this.splash;
    const busy = at.map((s, i) => [s, s + this.lengths[i]]);
    const days = dives(busy, need);
    // A longer dive than usual makes the sea deeper rather than leaving the picture.
    const deepest = Math.max(DEEPEST, ...days.map((d) => d.depth));
    const y = (min) => SKY + (min / deepest) * (h - SKY - 58);
    const out = [];

    // Interruptions float: they are drawn first, and the water covers their feet.
    if (this.bars)
      busy.forEach(([s, e]) => {
        if (s < until)
          out.push(
            `<rect class="cut" x="${x(s)}" y="${SKY - 34}" width="${x(e - s) + 1}" height="42"/>`,
          );
      });
    // From one edge of the window to the other: the page is wider than the day.
    const side = innerWidth;
    let surface = `M${-side} ${h + 400}`;
    for (let px = -side; px <= w + side; px += 8) surface += `L${px} ${wave(px).toFixed(1)}`;
    surface += `V${h + 400}Z`;
    const water = `${this.svg.id}-water`;
    out.push(
      `<clipPath id="${water}"><path d="${surface}"/></clipPath>`,
      `<path class="body" d="${surface}"/>`,
    );

    // How deep a session is, and two of them, and so on.
    for (let k = 1; k * need <= deepest; k++)
      out.push(`<path class="guide" opacity="${guide / k}" d="M0 ${y(k * need)}H${w}"/>`);

    let count = 0;
    for (const d of days) {
      if (d.start >= until) break;
      const end = Math.min(d.end, until);
      const depth = end - d.start;
      const px = x(d.start);
      out.push(
        `<path class="under" clip-path="url(#${water})" d="M${px} ${SKY - 6}V${SKY}L${x(end)} ${y(depth)}V${SKY - 6}Z"/>`,
        `<path class="line" d="M${px} ${SKY}L${x(end)} ${y(depth)}"/>`,
      );
      for (let k = 1; k * need <= depth + 1e-6; k++) {
        count++;
        const [a, b] = [(k - 1) * need, k * need];
        out.push(
          `<path class="session" opacity="${guide}" d="M${x(d.start + a)} ${y(a)}L${x(d.start + b)} ${y(b)}"/>`,
          `<circle class="pass" opacity="${guide}" cx="${x(d.start + b)}" cy="${y(b)}" r="6"/>`,
        );
      }
      if (until < d.end) {
        out.push(`<circle class="tip" cx="${x(end)}" cy="${y(depth)}" r="7"/>`);
        break;
      }
      // Pulled back up.
      if (d.end < DAY) out.push(`<path class="pull" d="M${x(d.end)} ${y(depth)}V${SKY}"/>`);
      const says = guide > 0.5 && d.short ? `${d.short} min short` : length(Math.round(depth));
      // Under its dive, or under the dashes where it would sit on them.
      const below = y(depth) + 22;
      const onGuide = guide > 0.5 && below > y(need) - 5 && below < y(need) + 20;
      if (x(depth) > (says.length + 1) * 7.5)
        out.push(
          `<text class="depth${guide > 0.5 && d.short ? " short" : ""}" x="${x(d.end)}" y="${onGuide ? y(need) + 21 : below}">${says}</text>`,
        );
    }
    out.push(
      `<text class="guide-says" opacity="${guide}" x="0" y="${y(need) + 21}">${length(need)}</text>`,
    );
    for (let min = 0; min <= DAY; min += 120) {
      const anchor = min === 0 ? "start" : min === DAY ? "end" : "middle";
      out.push(
        `<text class="hour" x="${x(min)}" y="${h - 8}" text-anchor="${anchor}">${clock(min)}</text>`,
      );
    }
    this.svg.innerHTML = out.join("");
    this.onCount?.(count, guide);
  }
}
