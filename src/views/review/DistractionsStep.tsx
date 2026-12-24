import type { ReviewData } from "../../bindings/ReviewData";
import { shortDate, weekdayShort } from "../../lib/dates";
import { busiestHours } from "../../lib/review";

export function DistractionsStep({ data }: { data: ReviewData }) {
  const d = data.distractions;
  const max = Math.max(1, ...d.byDay);
  const hours = busiestHours(d.byHour);
  return (
    <div className="grid gap-6">
      <p className="text-lg" data-testid="urges">
        {d.total === 0
          ? "No urges logged this week."
          : `${d.total} urge${d.total === 1 ? "" : "s"} resisted${
              d.perDeepHour != null ? `, ${d.perDeepHour.toFixed(1)} per deep hour` : ""
            }.`}
      </p>
      {d.total > 0 && (
        <>
          <div
            className="grid max-w-md grid-cols-7 items-end gap-2"
            role="list"
            aria-label="Urges per day"
          >
            {d.byDay.map((n, i) => {
              const date = data.week.days[i]?.date ?? "";
              return (
                <div
                  key={date}
                  role="listitem"
                  aria-label={`${shortDate(date)}: ${n}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="text-muted text-xs">{n || ""}</span>
                  <div className="flex h-20 w-full items-end">
                    <div
                      className="bg-shallow w-full rounded-t"
                      style={{ height: `${(n / max) * 100}%` }}
                    />
                  </div>
                  <span className="text-muted text-xs">{weekdayShort(date)}</span>
                </div>
              );
            })}
          </div>
          {hours.length > 0 && (
            <p>
              Most urges came around{" "}
              {hours.map((h, i) => (
                <span key={h.hour}>
                  {i > 0 && (i === hours.length - 1 ? " and " : ", ")}
                  {h.hour} ({h.count})
                </span>
              ))}
              .
            </p>
          )}
        </>
      )}
      {data.distractionNotes.length > 0 && (
        <div>
          <h3 className="mb-2 font-medium">From your session logs</h3>
          <ul className="text-muted list-disc pl-5">
            {data.distractionNotes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
