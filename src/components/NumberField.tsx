import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { numberProblem, parseNumberField } from "../lib/numberField";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number;
  /** Called with each valid number as it is typed; never with a half-typed one. */
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
};

/**
 * A number input that keeps what you type: clearing it to type anew no longer jumps to 0
 * (plan 2.9). Required, with the browser's own range and step checks, so a form whose field
 * isn't a valid number never submits. Leaving it invalid marks it and says why.
 */
export function NumberField({ value, onChange, min, max, step, className, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  const [shown, setShown] = useState(false);
  // Changed from outside (a preset button, a reload): show it, unless it is what we typed.
  if (seen !== value) {
    setSeen(value);
    if (parseNumberField(text, { min, max, step }) !== value) setText(String(value));
  }
  const problem = numberProblem(text, { min, max, step });
  const invalid = shown && problem !== undefined;
  // The browser's bubble on submit says the same as the tooltip.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.setCustomValidity(problem ?? ""), [problem]);
  const accept = (raw: string) => {
    setText(raw);
    const n = parseNumberField(raw, { min, max, step });
    if (n !== undefined) {
      setSeen(n);
      onChange(n);
    }
  };
  return (
    <input
      {...rest}
      ref={input}
      type="number"
      required
      min={min}
      max={max}
      step={step}
      className={`${className ?? "field"} ${invalid ? "border-alert" : ""}`}
      value={text}
      aria-invalid={invalid || undefined}
      title={invalid ? problem : rest.title}
      onChange={(e) => accept(e.target.value)}
      onBlur={(e) => {
        // Changed without an input event (a script, WebDriver's clear): take what it holds,
        // or this render would put the old text back.
        if (e.target.value !== text) accept(e.target.value);
        setShown(true);
        rest.onBlur?.(e);
      }}
    />
  );
}
