import type { ReviewData } from "../../bindings/ReviewData";
import type { Session } from "../../bindings/Session";
import { shortDate } from "../../lib/dates";
import { countedLine, feltLabel } from "../../lib/session";

export function SessionsStep({ data }: { data: ReviewData }) {
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-4" data-testid="best-worst">
        <SessionCard title="Best session" session={data.best} />
        <SessionCard title="Hardest session" session={data.worst} />
      </div>
      <p className="text-muted -mt-3 text-sm">Ranked by how they felt, then by length.</p>
      <p className="text-muted">
        {data.sessions.length} session{data.sessions.length === 1 ? "" : "s"} this week
        {data.abandoned > 0 && `, ${data.abandoned} ended early`}
        {data.unlogged > 0 && `, ${data.unlogged} not logged, so not counted`}
        {data.adjusted > 0 && `, ${data.adjusted} with minutes adjusted from the timer`}.
      </p>
    </div>
  );
}

function SessionCard({ title, session }: { title: string; session: Session | null }) {
  return (
    <div className="border-rule rounded-md border p-4">
      <h3 className="text-muted mb-1 text-sm">{title}</h3>
      {session ? (
        <>
          <p className="words text-xl">{session.intention}</p>
          <p className="text-muted text-sm">
            {shortDate(session.localDate)} · {countedLine(session)} · {feltLabel(session.quality)}
          </p>
          {session.accomplished && <p className="mt-2">{session.accomplished}</p>}
        </>
      ) : (
        <p className="text-muted">No logged session to show.</p>
      )}
    </div>
  );
}
