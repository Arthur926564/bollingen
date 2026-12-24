import type { InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange"> & {
  checked: boolean;
  /** Asks for the other state; the box shows it once `checked` says so. */
  onChange: (next: boolean) => void;
};

/**
 * A checkbox that never loses a click. React's own `onChange` compares the box with what it last
 * drew: an answer from the backend that arrives while a click is being handled redraws the box in
 * between, React then sees no change, and the tick was gone, unsaved (D44). A click is a click.
 * Space and a click on the label are clicks too.
 */
export function Checkbox({ checked, onChange, ...rest }: Props) {
  return (
    <input
      {...rest}
      // eslint-disable-next-line no-restricted-syntax -- the one place for it
      type="checkbox"
      checked={checked}
      onClick={() => onChange(!checked)}
      onChange={() => {}} // React asks for one next to `checked`.
    />
  );
}
