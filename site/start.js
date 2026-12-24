// Before the first paint: the story is pinned and drawn only where scripts run.
const page = document.documentElement;
page.classList.add("js");
// If one of them doesn't load, the page goes back to being its text.
addEventListener(
  "error",
  (e) => e.target.tagName === "SCRIPT" && page.classList.remove("js"),
  true,
);
