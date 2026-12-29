import { type ReactNode, useId } from "react";
import "./parts.css";

/** One of a few short answers, side by side. Nothing is chosen until the person chooses. */
export function Pills<T extends string | number>(props: {
  legend: ReactNode;
  hideLegend?: boolean;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="profile-pills" disabled={props.disabled}>
      <legend className={props.hideLegend ? "unseen" : undefined}>{props.legend}</legend>
      <div>
        {props.options.map((one) => (
          <label key={one.value}>
            <input
              type="radio"
              name={name}
              checked={props.value === one.value}
              disabled={one.disabled}
              onChange={() => props.onChange(one.value)}
            />
            <span>{one.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
