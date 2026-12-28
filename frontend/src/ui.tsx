// The few building blocks that every page shares.
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Refusal } from "./api";
import { Icon, type IconName } from "./icons";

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
  if (!of.error)
    return (
      <div className="loading" role="status">
        <span className="unseen">Loading…</span>
        <i />
        <i />
        <i />
      </div>
    );
  return (
    <div className="failed">
      <Icon name="warn" />
      <p role="alert">
        {/* Reading sends no input, so this can only be a mistake in the address. */}
        {of.error.status === 422 ? "There is nothing at this address." : of.error.message}
      </p>
      <button type="button" className="btn quiet small" onClick={() => void of.reload()}>
        Try again
      </button>
    </div>
  );
}

/** Nothing here yet, and what to do about it. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}

// --- Short messages -------------------------------------------------------------------

type Message = { id: number; text: string };
let messages: Message[] = [];
const listeners = new Set<() => void>();
let nextId = 1;
const setMessages = (next: Message[]) => {
  messages = next;
  for (const listener of listeners) listener();
};

/** Confirm a small success, without interrupting. */
export function say(text: string) {
  const id = nextId++;
  setMessages([...messages.slice(-1), { id, text }]);
  setTimeout(() => setMessages(messages.filter((message) => message.id !== id)), 5000);
}

export function Messages() {
  const shown = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => messages,
  );
  return (
    <div className="messages" role="status">
      {shown.map((message) => (
        <p key={message.id}>
          <Icon name="check" size={18} /> {message.text}
        </p>
      ))}
    </div>
  );
}

export function asRefusal(error: unknown): Refusal {
  if (error instanceof Refusal) return error;
  console.error(error);
  return new Refusal(0, "interface_error", "Something went wrong on this page. Reload it.");
}

export function Problem({ error }: { error?: Refusal }) {
  if (!error) return null;
  return (
    <div role="alert" className="problem">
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

export function useAction() {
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

type Look = "main" | "quiet" | "text" | "danger";
const look = (kind: Look, small?: boolean) => `btn ${kind}${small ? " small" : ""}`;

/** A change that can be undone, or that harms nobody. Others use `Confirm`. */
export function Act(props: {
  children: ReactNode;
  act: () => Promise<unknown>;
  kind?: Look;
  small?: boolean;
  icon?: IconName;
}) {
  const { busy, error, run } = useAction();
  return (
    <>
      <button
        type="button"
        className={look(props.kind ?? "quiet", props.small)}
        disabled={busy}
        onClick={() => void run(props.act)}
      >
        {props.icon && <Icon name={props.icon} size={18} />}
        {props.children}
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
  kind?: Look;
  /** What to say when it worked. */
  done?: string;
  className?: string;
}) {
  const { busy, error, run } = useAction();
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const values: Values = {
      text,
      exact: (name) => String(data.get(name) ?? ""),
      optional: (name) => text(name) || null,
      number: (name) => Number(text(name)),
      checked: (name) => data.has(name),
      moment: (name) => new Date(text(name)).toISOString(),
    };
    if (await run(() => props.submit(values))) {
      if (props.done) say(props.done);
      if (!props.keep) form.reset();
    }
  }
  return (
    <form className={props.className ?? "form"} onSubmit={(event) => void onSubmit(event)}>
      {props.children}
      <Problem error={error} />
      <button type="submit" className={look(props.kind ?? "main")} disabled={busy}>
        {props.label}
      </button>
    </form>
  );
}

/**
 * Ask before something that cannot be undone. The first focus is on the safe choice, and
 * Escape cancels. `prepare` reads what would happen, and is repeated when it was out of date.
 */
export function Confirm<T>(props: {
  open: string;
  kind?: Look;
  small?: boolean;
  icon?: IconName;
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
      <button
        type="button"
        className={look(props.kind ?? "quiet", props.small)}
        disabled={busy}
        onClick={() => void start()}
      >
        {props.icon && <Icon name={props.icon} size={18} />}
        {props.open}
      </button>
      {!found && <Problem error={error} />}
      <dialog ref={dialog} aria-labelledby={heading} onClose={() => setFound(undefined)}>
        {found && (
          <form onSubmit={(event) => void onSubmit(event)}>
            <h2 id={heading}>{props.title}</h2>
            <div className="dialog-body">{props.body(found.value)}</div>
            <Problem error={error} />
            <div className="dialog-actions">
              <button
                type="button"
                className="btn quiet"
                ref={safe}
                onClick={() => dialog.current?.close()}
              >
                {stop ? "Close" : "Go back"}
              </button>
              {!stop && (
                <button type="submit" className="btn danger" disabled={busy}>
                  {props.confirm}
                </button>
              )}
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

// --- Words ----------------------------------------------------------------------------

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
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

const ZONE_NAMES: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata" };
/** The current name of a zone. Browsers still use some older ones. */
export const zoneName = (zone: string) => (ZONE_NAMES[zone] ?? zone).replaceAll("_", " ");

/** The day as a small block, for scanning a list of sessions. */
export function DayBlock({ at }: { at: string }) {
  const day = new Date(at);
  const part = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-GB", options);
  return (
    <span className="day-block" aria-hidden="true">
      <span>{part({ weekday: "short" })}</span>
      <b>{part({ day: "numeric" })}</b>
      <span>{part({ month: "short" })}</span>
    </span>
  );
}

/** Everything about a page that sits above its content. */
export function PageHead(props: { title: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{props.title}</h1>
        {props.children}
      </div>
      {props.aside && <div className="page-aside">{props.aside}</div>}
    </div>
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
