// Everything that a person fills in. Each control has a visible label, and says its own fault.
import * as RadixCheckbox from "@radix-ui/react-checkbox";
import * as RadixSwitch from "@radix-ui/react-switch";
import {
  createContext,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useAction } from "../lib/action";
import { Button, type Look } from "./button";
import { Icon } from "./icon";
import { Notice } from "./notice";
import { say } from "./toast";
import "./field.css";

// --- Forms ----------------------------------------------------------------------------

type Faults = { field: string; message: string }[];
const FormState = createContext<{ busy: boolean; faults: Faults }>({ busy: false, faults: [] });

/** What the server refused about one field. Its names can have parts, as in "learn.minutes". */
const useFault = (name?: string) =>
  useContext(FormState).faults.find((one) => name && one.field.split(".").includes(name))?.message;

/**
 * Sends what was filled in, shows what was refused at its field, and puts the focus there.
 *
 *   <Form action={(data) => patch("/me", { display_name: data.get("display_name") })} done="Saved">
 *     <TextField name="display_name" label="Name" required />
 *     <SubmitButton>Save</SubmitButton>
 *   </Form>
 *
 * Name fields as the API does. `keep` leaves the values where they are.
 */
export function Form(props: {
  action: (data: FormData) => Promise<unknown>;
  children: ReactNode;
  done?: string;
  keep?: boolean;
  className?: string;
  label?: string;
}) {
  const { busy, error, run } = useAction();
  const [seen, setSeen] = useState<string[]>([]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const sent = event.currentTarget;
    const names = [...sent.elements].map((one) => (one as HTMLInputElement).name).filter(Boolean);
    setSeen(names);
    if (await run(() => props.action(new FormData(sent)))) {
      if (props.done) say(props.done);
      if (!props.keep) sent.reset();
    }
  }
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-refused]')
        ?.focus();
  }, [error]);
  const faults = error?.fields ?? [];
  // A fault that belongs to no visible field must not be lost.
  const rest = faults.filter((one) => !seen.some((name) => one.field.split(".").includes(name)));
  return (
    <FormState value={{ busy, faults }}>
      <form
        ref={form}
        className={props.className ?? "ui-form"}
        aria-label={props.label}
        onSubmit={(event) => void submit(event)}
      >
        {props.children}
        {error && (faults.length === 0 || rest.length > 0) && (
          <div data-refused tabIndex={-1} className="ui-form-refused">
            <Notice tone="danger">
              {error.message}
              {rest.map((one) => (
                <span key={one.field} className="ui-form-more">
                  {one.field}: {one.message}
                </span>
              ))}
            </Notice>
          </div>
        )}
      </form>
    </FormState>
  );
}

export function SubmitButton(props: { children: ReactNode; look?: Look; wide?: boolean }) {
  return <Button {...props} type="submit" busy={useContext(FormState).busy} />;
}

// --- One field ------------------------------------------------------------------------

export type FieldProps = {
  label: ReactNode;
  /** What to write, or who can see it. Always visible, before the field. */
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  /** Only for screen readers, when the page shows the same words nearby. */
  hideLabel?: boolean;
};

export function Field(
  props: FieldProps & {
    id: string;
    className?: string;
    children: ReactNode;
  },
) {
  const { id, label, hint, error, optional, hideLabel } = props;
  return (
    <div className={`ui-field ${props.className ?? ""}`}>
      <label htmlFor={id} id={`${id}-label`} className={hideLabel ? "unseen" : "ui-label"}>
        {label}
        {optional && <span className="ui-optional"> optional</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="ui-hint">
          {hint}
        </p>
      )}
      {props.children}
      {error && (
        <p id={`${id}-error`} className="ui-error">
          <Icon name="warn" size={16} /> {error}
        </p>
      )}
    </div>
  );
}

export const describe = (id: string, hint: unknown, error: unknown) => ({
  "aria-describedby":
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
  "aria-invalid": error ? true : undefined,
});

function take<T extends FieldProps>(props: T) {
  const { label, hint, error, optional, hideLabel, ...rest } = props;
  return { field: { label, hint, optional, hideLabel }, error, rest };
}

export function TextField(props: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const own = useId();
  const { field, error: given, rest } = take(props);
  const id = rest.id ?? own;
  const error = useFault(rest.name) ?? given;
  return (
    <Field {...field} id={id} error={error} className={rest.className}>
      <input
        {...rest}
        id={id}
        className="ui-input"
        {...describe(id, field.hint, error)}
      />
    </Field>
  );
}

/** For a password: it can be shown while it is written. */
export function PasswordField(
  props: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "type">,
) {
  const [shown, setShown] = useState(false);
  const own = useId();
  const { field, error: given, rest } = take(props);
  const id = rest.id ?? own;
  const error = useFault(rest.name) ?? given;
  return (
    <Field {...field} id={id} error={error}>
      <span className="ui-with-end">
        <input
          {...rest}
          id={id}
          type={shown ? "text" : "password"}
          className="ui-input"
          {...describe(id, field.hint, error)}
        />
        <button
          type="button"
          className="ui-end"
          aria-pressed={shown}
          aria-label="Show password"
          onClick={() => setShown(!shown)}
        >
          <Icon name={shown ? "hidden" : "eye"} />
        </button>
      </span>
    </Field>
  );
}

/** With `maxLength`, it says how much is left once that matters. */
export function TextArea(props: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const own = useId();
  const { field, error: given, rest } = take(props);
  const id = rest.id ?? own;
  const error = useFault(rest.name) ?? given;
  const [length, setLength] = useState(String(rest.value ?? rest.defaultValue ?? "").length);
  const left = (rest.maxLength ?? Number.POSITIVE_INFINITY) - length;
  return (
    <Field {...field} id={id} error={error}>
      <textarea
        rows={3}
        {...rest}
        id={id}
        className="ui-input"
        onChange={(event) => {
          setLength(event.target.value.length);
          rest.onChange?.(event);
        }}
        {...describe(id, field.hint, error)}
      />
      {left <= 60 && (
        <p className="ui-left" role="status">
          {left} {left === 1 ? "character" : "characters"} left
        </p>
      )}
    </Field>
  );
}

/** For a short list. It opens the phone's own chooser. For more than about 12, use Combobox. */
export function Select(
  props: FieldProps &
    SelectHTMLAttributes<HTMLSelectElement> & {
      options: { value: string | number; label: string }[];
      /** Shown while nothing is chosen. */
      empty?: string;
    },
) {
  const own = useId();
  const { field, error: given, rest } = take(props);
  const { options, empty, ...select } = rest;
  const id = select.id ?? own;
  const error = useFault(select.name) ?? given;
  return (
    <Field {...field} id={id} error={error} className={select.className}>
      <span className="ui-with-end">
        <select
          {...select}
          id={id}
          className="ui-input"
          {...describe(id, field.hint, error)}
        >
          {empty !== undefined && <option value="">{empty}</option>}
          {options.map((one) => (
            <option key={one.value} value={one.value}>
              {one.label}
            </option>
          ))}
        </select>
        <span className="ui-end">
          <Icon name="down" />
        </span>
      </span>
    </Field>
  );
}

// --- Yes or no, and one of a few ------------------------------------------------------

type Tick = {
  label: ReactNode;
  hint?: ReactNode;
  name?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (on: boolean) => void;
  disabled?: boolean;
};

/** Part of a form that is sent later. */
export function Checkbox({ label, hint, onChange, ...rest }: Tick & { required?: boolean }) {
  const id = useId();
  return (
    <div className="ui-tick">
      <RadixCheckbox.Root
        {...rest}
        id={id}
        className="ui-box"
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={(on) => onChange?.(on === true)}
      >
        <RadixCheckbox.Indicator>
          <Icon name="check" size={16} />
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <label htmlFor={id}>
        {label}
        {hint && <small id={`${id}-hint`}>{hint}</small>}
      </label>
    </div>
  );
}

/** Takes effect at once. */
export function Switch({ label, hint, onChange, ...rest }: Tick) {
  const id = useId();
  return (
    <div className="ui-tick is-switch">
      <label htmlFor={id}>
        {label}
        {hint && <small id={`${id}-hint`}>{hint}</small>}
      </label>
      <RadixSwitch.Root
        {...rest}
        id={id}
        className="ui-switch"
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={onChange}
      >
        <RadixSwitch.Thumb className="ui-thumb" />
      </RadixSwitch.Root>
    </div>
  );
}

export type Card<T extends string> = {
  value: T;
  title: ReactNode;
  text?: ReactNode;
  disabled?: boolean;
  /** Something to look at beside the words, such as a Portrait. */
  picture?: ReactNode;
};

/** A choice between a few things that need a sentence each. */
export function RadioCards<T extends string>(props: {
  legend: ReactNode;
  hideLegend?: boolean;
  options: Card<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  name?: string;
  columns?: 1 | 2 | 3;
  error?: string;
}) {
  const own = useId();
  const name = props.name ?? own;
  const error = useFault(props.name) ?? props.error;
  return (
    <fieldset
      className="ui-cards"
      aria-describedby={error ? `${own}-error` : undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend className={props.hideLegend ? "unseen" : "ui-label"}>{props.legend}</legend>
      <div className={`ui-cards-in is-${props.columns ?? 1}`}>
        {props.options.map((one) => (
          <label key={one.value} className="ui-card">
            <input
              type="radio"
              name={name}
              value={one.value}
              checked={props.value === one.value}
              disabled={one.disabled}
              onChange={() => props.onChange(one.value)}
            />
            <span>
              <b>{one.title}</b>
              {one.text}
            </span>
            {one.picture}
          </label>
        ))}
      </div>
      {error && (
        <p id={`${own}-error`} className="ui-error">
          <Icon name="warn" size={16} /> {error}
        </p>
      )}
    </fieldset>
  );
}

