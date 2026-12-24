import type { ComponentProps } from "react";

const TONE = { muted: "text-muted", ink: "text-ink", deep: "text-deep" } as const;

/** A button that reads as text: for the lesser actions next to a page's main one. */
export function LinkButton({
  tone = "muted",
  className = "",
  ...button
}: { tone?: keyof typeof TONE } & Omit<ComponentProps<"button">, "type">) {
  return (
    <button
      type="button"
      className={`${TONE[tone]} cursor-pointer text-sm underline-offset-2 hover:underline ${className}`}
      {...button}
    />
  );
}
