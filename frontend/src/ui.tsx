// The few building blocks that every page shares.
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Refusal } from "./api";

// --- Reading --------------------------------------------------------------------------

export type Loaded<T> = { data?: T; error?: Refusal; reload: () => Promise<void> };

/** Read something, and read it again when `reload` is called or `deps` change. */
export function useLoad<T>(read: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data?: T; error?: Refusal }>({});
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const data = await read();
      if (mine === latest.current) setState({ data });
    } catch (error) {
      if (mine === latest.current) setState({ error: asRefusal(error) });
    }
  }, deps);
  useEffect(() => {
    setState({});
    void reload();
    return () => void latest.current++;
  }, [reload]);
  return { ...state, reload };
}

export function Show<T>({ of, children }: { of: Loaded<T>; children: (data: T) => ReactNode }) {
  if (of.data !== undefined) return <>{children(of.data)}</>;
  if (!of.error) return <p role="status">Loading…</p>;
  return (
    <>
      <p role="alert">{of.error.message}</p>
      <button type="button" onClick={() => void of.reload()}>
        Try again
      </button>
    </>
  );
}

export function asRefusal(error: unknown): Refusal {
  if (error instanceof Refusal) return error;
  console.error(error);
  return new Refusal(0, "interface_error", "Something went wrong on this page. Reload it.");
}

function Problem({ error }: { error?: Refusal }) {
  if (!error) return null;
  return (
    <div role="alert">
      {error.message}
      {error.fields.length > 0 && (
        <ul>
          {error.fields.map((item) => (
            <li key={item.field + item.message}>
              {item.field}: {item.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- Changing -------------------------------------------------------------------------

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refusal>();
  async function run(act: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    try {
      await act();
      return true;
    } catch (problem) {
      setError(asRefusal(problem));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(undefined) };
}

/** A change that can be undone, or that harms nobody. Others use `Confirm`. */
export function Act({ children, act }: { children: ReactNode; act: () => Promise<unknown> }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void run(act)}>
        {children}
      </button>
      <Problem error={error} />
    </>
  );
}

export type Values = {
  text: (name: string) => string;
  /** Not trimmed, for passwords. */
  exact: (name: string) => string;
  optional: (name: string) => string | null;
  number: (name: string) => number;
  checked: (name: string) => boolean;
  /** A local date and time, sent with its offset. */
  moment: (name: string) => string;
};

export function Form(props: {
  label: string;
  submit: (values: Values) => Promise<unknown>;
  children: ReactNode;
  keep?: boolean;
}) {
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    setDone(false);
    const values: Values = {
      text,
      exact: (name) => String(data.get(name) ?? ""),
      optional: (name) => text(name) || null,
      number: (name) => Number(text(name)),
      checked: (name) => data.has(name),
      moment: (name) => new Date(text(name)).toISOString(),
    };
    if (await run(() => props.submit(values))) {
      setDone(true);
      if (!props.keep) form.reset();
    }
  }
  return (
    <form onSubmit={(event) => void onSubmit(event)}>
      {props.children}
      <button type="submit" disabled={busy}>
        {props.label}
      </button>
      <Problem error={error} />
      <span role="status">{done && "Done."}</span>
    </form>
  );
}

/**
 * Ask before something that cannot be undone. The first focus is on the safe choice, and
 * Escape cancels. `prepare` reads what would happen, and is repeated when it was out of date.
 */
export function Confirm<T>(props: {
  open: string;
  title: string;
  prepare: () => Promise<T>;
  body: (found: T) => ReactNode;
  confirm: string;
  /** Leave out the dangerous button, because the action would be refused. */
  impossible?: (found: T) => boolean;
  act: (found: T, values: FormData) => Promise<unknown>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [found, setFound] = useState<{ value: T }>();
  const { busy, error, run, clear } = useAction();

  async function start() {
    clear();
    await run(async () => {
      setFound({ value: await props.prepare() });
    });
  }
  useEffect(() => {
    if (!found || dialog.current?.open) return;
    dialog.current?.showModal();
    safe.current?.focus();
  }, [found]);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!found) return;
    const values = new FormData(event.currentTarget);
    await run(async () => {
      try {
        await props.act(found.value, values);
      } catch (problem) {
        if (problem instanceof Refusal && problem.code === "out_of_date")
          setFound({ value: await props.prepare() }); // Show the new state, and ask again.
        throw problem;
      }
      dialog.current?.close();
    });
  }
  const stop = found && props.impossible?.(found.value);
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void start()}>
        {props.open}
      </button>
      {!found && <Problem error={error} />}
      <dialog ref={dialog} aria-labelledby={heading} onClose={() => setFound(undefined)}>
        {found && (
          <form onSubmit={(event) => void onSubmit(event)}>
            <h2 id={heading}>{props.title}</h2>
            {props.body(found.value)}
            <Problem error={error} />
            <button type="button" ref={safe} onClick={() => dialog.current?.close()}>
              {stop ? "Close" : "Go back"}
            </button>
            {!stop && (
              <button type="submit" disabled={busy}>
                {props.confirm}
              </button>
            )}
          </form>
        )}
      </dialog>
    </>
  );
}

// --- Words ----------------------------------------------------------------------------

export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const LEVELS = ["New to it", "Basics", "Working level", "Advanced"];
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function When({ from, to }: { from: string; to?: string }) {
  const start = new Date(from);
  const day: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  };
  const clock: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  return (
    <time dateTime={from}>
      {start.toLocaleString("en-GB", day)}
      {to && ` to ${new Date(to).toLocaleTimeString("en-GB", clock)}`}
    </time>
  );
}

/** For a date and time field, which has no time zone of its own. */
export function toField(moment: Date): string {
  const local = new Date(moment.getTime() - moment.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export const names = (people: { display_name: string }[]) =>
  people.map((person) => person.display_name).join(", ");
export const count = (number: number, one: string, many = `${one}s`) =>
  `${number} ${number === 1 ? one : many}`;

export function LevelField(props: {
  name: string;
  label: string;
  from?: number;
  value?: number;
  /** Offer to leave it unchanged, as the first choice. */
  same?: boolean;
}) {
  return (
    <label>
      {props.label}
      <select name={props.name} defaultValue={props.value}>
        {props.same && <option value="">No change</option>}
        {LEVELS.map((name, level) =>
          level < (props.same ? 1 : (props.from ?? 0)) ? null : (
            <option key={name} value={level}>
              {name}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
