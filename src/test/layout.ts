import { vi } from "vitest";

/** jsdom lays nothing out. Every element is `height` pixels high, at the top of the window;
 * `resize` changes that and tells those who watch, `set` only changes it. */
export function stubLayout(height = 0) {
  let now = height;
  const watching = new Set<() => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private told: () => void) {}
      observe = () => watching.add(this.told);
      disconnect = () => watching.delete(this.told);
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => now);
  const set = (next: number) => {
    now = next;
  };
  return {
    set,
    resize: (next: number) => {
      set(next);
      watching.forEach((told) => told());
    },
  };
}
