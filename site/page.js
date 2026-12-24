// Draws the two days. Without it the page still shows the first one and all its text.
import {
  DAY,
  LOST,
  STEP,
  bestMove,
  canMove,
  clock,
  gaps,
  length,
  sessions,
  spread,
  word,
} from "./day.js";

const $ = (id) => document.getElementById(id);
const pct = (min) => `${(min / DAY) * 100}%`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);
let need = 90;

/** The session shapes of one day: drawn where `starts` says, the rest faded out. */
function shapes(box) {
  const made = [];
  return (starts) => {
    while (made.length < starts.length) {
      const el = document.createElement("i");
      el.className = "fit off";
      box.append(el);
      made.push(el);
    }
    made.forEach((el, i) => {
      el.classList.toggle("off", i >= starts.length);
      if (i >= starts.length) return;
      el.style.left = pct(starts[i]);
      el.style.width = `calc(${pct(need)} - 3px)`;
      el.textContent = length(need);
    });
  };
}

function choices(box, values, label, pick) {
  const buttons = values.map((v) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label(v);
    b.onclick = () => pick(v);
    box.append(b);
    return b;
  });
  return (now) =>
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(values[i] === now)));
}

const show = (id, n) => {
  $(id).textContent = n;
  $(id).classList.toggle("none", n === 0);
};

// The first day: twelve grains of five minutes, gathered into 1 to 12 pieces.
$("hour").replaceChildren();
const PIECES = [1, 2, 3, 4, 6, 12];
const drawHour = shapes($("hour"));
const grains = Array.from({ length: 12 }, () => {
  const el = document.createElement("i");
  el.className = "cut";
  el.style.width = `calc(${pct(5)} + 0.5px)`;
  $("hour").append(el);
  return el;
});
let pieces = 1;
const markPieces = choices($("pieces"), PIECES, String, (n) => {
  pieces = n;
  hour();
});
const markNeed = choices($("need"), [25, 45, 60, 90, 120], length, (n) => {
  need = n;
  hour();
  day();
});

function hour() {
  const busy = spread(pieces);
  const each = 12 / pieces;
  grains.forEach((g, i) => {
    g.style.left = pct(busy[Math.floor(i / each)][0] + (i % each) * 5);
  });
  const free = gaps(busy);
  const starts = sessions(free, need);
  drawHour(starts);
  show("hour-count", starts.length);
  const n = starts.length;
  const cut =
    pieces === 1
      ? "In one piece, the hour leaves two stretches of"
      : `${capital(word(pieces))} pieces of ${LOST / pieces} minutes leave ${word(pieces + 1)} stretches of`;
  const left =
    n === 0
      ? `Not one session of ${length(need)} fits, though seven hours are still free.`
      : `${capital(word(n))} session${n === 1 ? "" : "s"} of ${length(need)} still fit${n === 1 ? "s" : ""}.`;
  $("hour-says").textContent = `${cut} ${length(free[0][1])}. ${left}`;
  markPieces(pieces);
  markNeed(need);
}

// The second day: meetings to move.
const SAMPLE = [
  { name: "Stand-up", start: 60, length: 30 },
  { name: "Client call", start: 165, length: 45 },
  { name: "Lunch", start: 225, length: 45, fixed: true },
  { name: "1:1", start: 330, length: 30 },
];
let meetings = SAMPLE;
const drawDay = shapes($("day"));
const els = SAMPLE.map((m, i) => {
  const el = document.createElement("div");
  el.className = "meeting";
  el.textContent = m.name;
  el.tabIndex = 0;
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", m.name);
  el.setAttribute("aria-valuemin", "0");
  el.setAttribute("aria-valuemax", String(DAY - m.length));
  $("day").append(el);
  const move = (to) => {
    const start = Math.round(to / STEP) * STEP;
    if (start === meetings[i].start || !canMove(meetings, i, start)) return;
    meetings = meetings.with(i, { ...meetings[i], start });
    day();
  };
  let grip;
  el.onpointerdown = (e) => {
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
    if (!by) return;
    e.preventDefault();
    move(meetings[i].start + by);
  };
  return el;
});

function day(says) {
  meetings.forEach((m, i) => {
    els[i].style.left = pct(m.start);
    els[i].style.width = pct(m.length);
    els[i].setAttribute("aria-valuenow", String(m.start));
    els[i].setAttribute("aria-valuetext", `${clock(m.start)} to ${clock(m.start + m.length)}`);
  });
  const free = gaps(meetings.map((m) => [m.start, m.start + m.length]));
  const starts = sessions(free, need);
  const n = starts.length;
  drawDay(starts);
  show("day-count", n);
  const longest = Math.max(...free.map(([a, b]) => b - a));
  $("day-says").textContent =
    says ??
    `${capital(word(n))} session${n === 1 ? "" : "s"} of ${length(need)} fit${n === 1 ? "s" : ""}. The longest free stretch is ${length(longest)}.`;
}

$("best").onclick = () => {
  const move = bestMove(meetings, need);
  if (!move) return day(`No single move makes room for another session of ${length(need)}.`);
  const m = meetings[move.i];
  meetings = meetings.with(move.i, { ...m, start: move.start });
  day(
    `${m.name} moves from ${clock(m.start)} to ${clock(move.start)}, and ${word(move.count)} session${move.count === 1 ? "" : "s"} of ${length(need)} fit${move.count === 1 ? "s" : ""}. Nothing got shorter.`,
  );
};
$("again").onclick = () => {
  meetings = SAMPLE;
  day();
};

hour();
day();
for (const el of document.querySelectorAll("[data-needs-script]")) el.hidden = false;
