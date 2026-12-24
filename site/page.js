// The story you scroll through, then the day you can change. Without this file the page is its text.
import {
  DAY,
  SAMPLE,
  STEP,
  bestMove,
  canMove,
  clock,
  daySays,
  length,
  moveSays,
  nextPlace,
  room,
  spread,
} from "./day.js";
import { Sea } from "./sea.js";

const $ = (id) => document.getElementById(id);
const pct = (min) => `${(min / DAY) * 100}%`;
for (const el of document.querySelectorAll("[data-needs-script]")) el.hidden = false;

// The lost hour: twelve grains of five minutes, gathered into 1 to 12 pieces.
const cut = (pieces) => {
  const each = 12 / pieces;
  return spread(pieces).flatMap(([start]) => Array.from({ length: each }, (_, i) => start + i * 5));
};
const [number, noun] = $("tally").children;
const story = new Sea($("hour"), {
  lengths: Array(12).fill(5),
  bars: true,
  state: { at: cut(1), need: 90, guide: 0, until: 0 },
  onCount: (n, guide) => {
    number.textContent = n;
    noun.textContent = n === 1 ? "session fits" : "sessions fit";
    $("tally").classList.toggle("none", n === 0);
    $("tally").style.opacity = guide;
  },
});

/** One per caption. Each says all it needs, so you can arrive from either side. */
const SCENES = [
  () => story.to({ at: cut(1), guide: 0, until: DAY }, 900),
  // The day runs again, counting the sessions as it passes them.
  async () => {
    if (!(await story.to({ at: cut(1), guide: 1 }, 700))) return;
    story.state = { ...story.state, until: 0 };
    await story.to({ until: DAY }, 3200);
  },
  () => story.to({ at: cut(3), guide: 1, until: DAY }, 1600),
  () => story.to({ at: cut(4), guide: 1, until: DAY }, 1600),
  () => story.to({ at: cut(12), guide: 1, until: DAY }, 1900),
];
const captions = [...document.querySelectorAll(".caption")];
let scene;
function follow() {
  const box = $("story").getBoundingClientRect();
  const through = -box.top / Math.max(1, box.height - innerHeight);
  const now = Math.min(SCENES.length - 1, Math.max(0, Math.floor(through * SCENES.length)));
  if (now === scene) return;
  const first = scene === undefined && now === 0;
  scene = now;
  captions.forEach((c, i) => c.classList.toggle("on", i === now));
  // The first look at the page: the day draws itself.
  if (first) void story.to({ until: DAY }, 3600);
  else void SCENES[now]();
}
addEventListener("scroll", follow, { passive: true });
addEventListener("resize", follow);
follow();

// The day you can change.
let need = 90;
let meetings = SAMPLE;
const sea = new Sea($("line"), {
  lengths: SAMPLE.map((m) => m.length),
  state: { at: SAMPLE.map((m) => m.start), need, guide: 1, until: DAY },
});
const els = SAMPLE.map((m, i) => {
  const el = document.createElement("div");
  el.className = "meeting";
  el.textContent = m.name;
  el.tabIndex = 0;
  el.style.width = pct(m.length);
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", m.name);
  el.setAttribute("aria-valuemin", "0");
  el.setAttribute("aria-valuemax", String(DAY - m.length));
  $("day").append(el);
  const move = (to) => {
    const start = Math.round(to / STEP) * STEP;
    if (start === meetings[i].start || !canMove(meetings, i, start)) return;
    meetings = meetings.with(i, { ...meetings[i], start });
    day({ ms: 260 });
  };
  let grip;
  el.onpointerdown = (e) => {
    if (e.button) return;
    el.setPointerCapture(e.pointerId);
    grip = e.clientX - el.getBoundingClientRect().left;
    el.classList.add("held");
  };
  el.onpointermove = (e) => {
    if (grip === undefined) return;
    const box = $("day").getBoundingClientRect();
    move(((e.clientX - grip - box.left) / box.width) * DAY);
  };
  el.onpointerup = el.onpointercancel = () => {
    grip = undefined;
    el.classList.remove("held");
  };
  el.onkeydown = (e) => {
    const by = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP }[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    move(nextPlace(meetings, i, by));
  };
  return el;
});

function day({ says, quiet = false, ms = 900 } = {}) {
  meetings.forEach((m, i) => {
    els[i].style.transitionDuration = `${ms}ms`;
    els[i].style.left = pct(m.start);
    els[i].setAttribute("aria-valuenow", String(m.start));
    els[i].setAttribute("aria-valuetext", `${clock(m.start)} to ${clock(m.start + m.length)}`);
  });
  void sea.to({ at: meetings.map((m) => m.start), need }, ms);
  const n = room(meetings, need);
  $("day-count").textContent = n;
  $("day-count").classList.toggle("none", n === 0);
  // The slider already speaks for itself.
  $("day-says").setAttribute("aria-live", quiet ? "off" : "polite");
  $("day-says").textContent = says ?? daySays(meetings, need);
}

$("need").oninput = (e) => {
  need = Number(e.target.value);
  $("need-says").textContent = length(need);
  e.target.setAttribute("aria-valuetext", length(need));
  day({ quiet: true, ms: 160 });
};
$("best").onclick = () => {
  const move = bestMove(meetings, need);
  const says = moveSays(meetings, move, need);
  if (move) meetings = meetings.with(move.i, { ...meetings[move.i], start: move.start });
  day({ says });
};
$("again").onclick = () => {
  meetings = SAMPLE;
  day();
};
day({ quiet: true, ms: 0 });
