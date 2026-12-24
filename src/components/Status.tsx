/** How a save, an import or an export went. */
export type Status = { ok: boolean; text: string } | undefined;

export function StatusNote({
  status,
  className = "",
  testId,
}: {
  status: Status;
  className?: string;
  testId?: string;
}) {
  if (!status) return null;
  return (
    <p
      role="status"
      data-testid={testId}
      className={`${status.ok ? "text-muted" : "text-alert"} ${className}`}
    >
      {status.text}
    </p>
  );
}
