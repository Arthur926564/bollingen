import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import { numberProblem, parseNumberField } from "../lib/numberField";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  /** Undefined: nothing entered yet. */
  value: number | undefined;
  /** Called with each valid number as it is typed; never with a half-typed one. */
  onChange: (value: number) => void;
  /** What is wrong with the text on screen (undefined when nothing is), for a page that
   * acts on the value without a form: it must not use the last valid one silently. */
  onProblem?: (problem: string | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
};

const shownAs = (value: number | undefined) => (value === undefined ? "" : String(value));

/**
 * A number input that keeps what you type: clearing it to type anew no longer jumps to 0
 * (plan 2.9). Required, with the browser's own range and step checks, so a form whose field
 * isn't a valid number never submits. Leaving it invalid marks it and says why.
 */
export function NumberField({
  value,
  onChange,
  onProblem,
  min,
  max,
  step,
  className,
  ...rest
}: Props) {
  const [text, setText] = useState(shownAs(value));
  const [seen, setSeen] = useState(value);
  const [shown, setShown] = useState(false);
  // Changed from outside (a preset button, a reload): show it, unless it is what we typed.
  if (seen !== value) {
    setSeen(value);
    if (parseNumberField(text, { min, max, step }) !== value) setText(shownAs(value));
  }
  const problem = numberProblem(text, { min, max, step });
  const invalid = shown && problem !== undefined;
  // The browser's bubble on submit says the same as the line below the field.
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.setCustomValidity(problem ?? "");
  }, [problem]);
  const reportProblem = useRef(onProblem);
  useEffect(() => {
    reportProblem.current = onProblem;
  });
  useEffect(() => {
    reportProblem.current?.(problem);
  }, [problem]);
  // Gone from the page: its text is gone too, so nothing is wrong any more.
  useEffect(() => () => reportProblem.current?.(undefined), []);
  const accept = (raw: string) => {
    setText(raw);
    const n = parseNumberField(raw, { min, max, step });
    if (n !== undefined) {
      setSeen(n);
      onChange(n);
    }
  };
  return (
    <span className="grid gap-1">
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
        aria-describedby={invalid ? id : rest["aria-describedby"]}
        onChange={(e) => accept(e.target.value)}
        onBlur={(e) => {
          // Changed without an input event (a script, WebDriver's clear): take what it holds,
          // or this render would put the old text back.
          if (e.target.value !== text) accept(e.target.value);
          setShown(true);
          rest.onBlur?.(e);
        }}
      />
      {invalid && (
        // Hidden from the label around it, or it would join the field's name; still its description.
        <span id={id} aria-hidden className="text-alert text-xs">
          {problem}
        </span>
      )}
    </span>
  );
}
