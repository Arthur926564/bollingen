const QUALITY = ["Scattered", "Shallow", "Steady", "Focused", "Absorbed"] as const;

/** What the rating says before you choose: the middle. */
export const QUALITY_AT_FIRST = 3;

/** How focused a session felt, from 1 to 5. */
export function QualityField({
  value,
  onChange,
}: {
  value: number;
  onChange: (quality: number) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5">How focused did it feel?</legend>
      <div className="flex flex-wrap gap-2">
        {QUALITY.map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={value === i + 1}
            className="btn aria-pressed:border-deep aria-pressed:bg-wash"
            onClick={() => onChange(i + 1)}
          >
            <span className="text-muted">{i + 1}</span> {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
