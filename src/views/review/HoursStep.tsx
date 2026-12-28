import type { ReviewData } from "../../bindings/ReviewData";
import { WeekChart } from "../../components/scoreboard/WeekChart";
import { shortDate } from "../../lib/dates";
import { formatMinutes } from "../../lib/session";

export function HoursStep({ data }: { data: ReviewData }) {
  return (
    <div className="grid gap-8">
      <div>
        <WeekChart week={data.week} today={data.week.days[6]?.date ?? ""} past />
        {data.byHandMinutes > 0 && (
          <p className="text-muted mt-2" data-testid="by-hand">
            {formatMinutes(data.byHandMinutes)} of this was added by hand: no timer measured it.
          </p>
        )}
      </div>
      <PlannedTable data={data} />
    </div>
  );
}

function PlannedTable({ data }: { data: ReviewData }) {
  const t = data.planned;
  if (!t.anyPlan) return null;
  return (
    <section aria-labelledby="planned-heading" className="max-w-md">
      <h3 id="planned-heading" className="mb-2">
        Deep time planned in the planner, and logged
      </h3>
      <table className="w-full text-sm" data-testid="planned-vs-logged">
        <thead className="text-muted">
          <tr>
            <th className="py-1 text-left font-normal">Day</th>
            <th className="py-1 text-right font-normal">Planned</th>
            <th className="py-1 text-right font-normal">Logged</th>
          </tr>
        </thead>
        <tbody className="divide-rule border-rule divide-y border-y">
          {t.rows.map((r) => (
            <tr key={r.date}>
              <td className="py-1">{shortDate(r.date)}</td>
              <td className="py-1 text-right">
                {r.planned === null ? "–" : formatMinutes(r.planned)}
              </td>
              <td className="py-1 text-right">{r.isFuture ? "" : formatMinutes(r.logged)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2" data-testid="planned-vs-logged-total">
        Planned {formatMinutes(t.planned)} · logged {formatMinutes(t.logged)}
        {t.ahead > 0 && (
          <span className="text-muted" data-testid="planned-ahead">
            {" "}
            · {formatMinutes(t.ahead)} more planned for the days ahead
          </span>
        )}
      </p>
      <p className="text-muted mt-1 text-sm">
        Planned: the deep blocks of each day's first plan, before any re-plan. Days you never opened
        in the planner show –.
      </p>
    </section>
  );
}
