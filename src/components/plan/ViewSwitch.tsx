/** Plan's two views. `W` does the same (`shortcuts.ts`). */
export function ViewSwitch({ week, onSwitch }: { week: boolean; onSwitch: () => void }) {
  return (
    <div role="group" aria-label="View" className="flex gap-1">
      {["Day", "Week"].map((name) => {
        const current = (name === "Week") === week;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={current}
            className="btn aria-pressed:border-deep aria-pressed:bg-wash px-2.5 py-1"
            onClick={current ? undefined : onSwitch}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
