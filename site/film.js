// The opening film: work fills a day, small interruptions push it out, and together they don't.
// CSS moves everything (transforms only); this says where to, and when.
import { DAY, FILM, hits } from "./day.js";

const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const put = (el, min, y = 0, turn = 0) => {
  el.style.setProperty("--x", (min / DAY) * 100);
  el.style.setProperty("--y", `${y}px`);
  el.style.setProperty("--turn", `${turn}deg`);
};
const SAY = {
  day: "A working day.",
  full: "Five pieces of work fit in it. Each needs an hour and a half without a break.",
  landing: "Then come the interruptions. Only 15 minutes each…",
  apart: "They took one hour in all. And now not one piece of work fits.",
  together: "The same four, one after the other: four pieces of work fit again.",
  end: "One hour of interruptions can cost you one piece of work, or all five.",
};

export function film() {
  const make = (className, html) => {
    const el = document.createElement("div");
    el.className = className;
    el.append(html);
    $("track").append(el);
    return el;
  };
  const pieces = FILM.work.map((name) => make("piece", name));
  const stops = FILM.names.map((name) => {
    const label = document.createElement("span");
    label.textContent = name;
    return make("stop", label);
  });

  /** Out of the day: below it, each lying its own way. */
  const drop = (i) => {
    pieces[i].classList.add("out");
    put(pieces[i], FILM.full[i] + [2, 6, 3, 8, 14][i], 132, [-3, 2.5, -2, 3, -2.5][i]);
  };
  const fit = (i, start) => {
    pieces[i].classList.remove("out", "away");
    put(pieces[i], start);
  };
  const scenes = {
    empty() {
      pieces.forEach((p, i) => {
        p.classList.remove("out");
        p.classList.add("away");
        put(p, FILM.full[i], -90);
      });
      stops.forEach((s, i) => {
        s.classList.remove("quiet");
        s.classList.add("away");
        put(s, FILM.apart[i], -60);
      });
    },
    apart() {
      stops.forEach((s, i) => {
        s.classList.remove("away", "quiet");
        put(s, FILM.apart[i]);
      });
      pieces.forEach((p, i) => {
        p.classList.remove("away");
        drop(i);
      });
      press("apart");
    },
    together() {
      stops.forEach((s, i) => {
        s.classList.remove("away");
        // Side by side there is no room for four names.
        s.classList.add("quiet");
        put(s, FILM.together[i]);
      });
      pieces.forEach((p, i) => {
        p.classList.remove("away");
        if (i < FILM.around.length) fit(i, FILM.around[i]);
        else drop(i);
      });
      press("together");
    },
  };
  const press = (which) => {
    for (const id of ["apart", "together"])
      $(id).setAttribute("aria-pressed", String(id === which));
  };

  let run = 0;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  async function say(text) {
    // Asked back for the words still there, on their way out.
    if ($("caption").textContent === text) return $("caption").classList.remove("changing");
    $("caption").classList.add("changing");
    const mine = run;
    if (!still.matches) await wait(250);
    if (mine !== run) return;
    $("caption").textContent = text;
    $("caption").classList.remove("changing");
  }

  async function play() {
    const mine = ++run;
    // The picture's own label tells the whole film: only what you choose is read out.
    $("caption").setAttribute("aria-live", "off");
    /** Hold a moment; false once something else was asked for. */
    const hold = async (ms) => {
      await wait(ms);
      return mine === run;
    };
    $("replay").textContent = "Skip";
    press();
    $("track").classList.add("instant");
    scenes.empty();
    void $("track").offsetWidth; // Starts from there, not from where the last film ended.
    $("track").classList.remove("instant");
    void say(SAY.day);
    if (!(await hold(1500))) return;
    void say(SAY.full);
    for (let i = 0; i < pieces.length; i++) {
      fit(i, FILM.full[i]);
      if (!(await hold(230))) return;
    }
    if (!(await hold(3000))) return;
    void say(SAY.landing);
    if (!(await hold(1100))) return;
    for (let i = 0; i < stops.length; i++) {
      stops[i].classList.remove("away");
      put(stops[i], FILM.apart[i]);
      if (!(await hold(300))) return;
      hits(FILM.apart[i]).forEach(drop);
      if (!(await hold(750))) return;
    }
    if (!(await hold(300))) return;
    void say(SAY.apart);
    scenes.apart();
    if (!(await hold(4200))) return;
    void say(SAY.together);
    scenes.together();
    if (!(await hold(4200))) return;
    finish();
  }
  function finish() {
    run++;
    scenes.together();
    void say(SAY.end);
    $("replay").textContent = "Play again";
  }
  const choose = (scene) => () => {
    run++;
    $("caption").setAttribute("aria-live", "polite");
    scenes[scene]();
    void say(SAY[scene]);
    $("replay").textContent = "Play again";
  };
  $("apart").onclick = choose("apart");
  $("together").onclick = choose("together");
  $("replay").onclick = () => ($("replay").textContent === "Skip" ? finish() : void play());

  if (still.matches) {
    $("replay").hidden = true;
    choose("apart")();
    return;
  }
  // On a low window the film is further down: it waits until you can see it.
  scenes.empty();
  $("caption").textContent = SAY.day;
  $("replay").textContent = "Play";
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    // Unless you already chose something.
    if (run === 0) void play();
  }).observe($("caption"));
}
