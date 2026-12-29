// Dialogs use the browser's own <dialog>. It holds the focus, gives it back, closes with Escape,
// and needs no style that the security policy would refuse.
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useAction } from "../lib/action";
import { Refusal } from "../lib/api";
import { Button, IconButton } from "./button";
import { Layer } from "./layer";
import { Refused } from "./notice";
import "./dialog.css";

type Frame = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Buttons at the end. They stay in view while the rest scrolls. */
  footer?: ReactNode;
  size?: "s" | "m" | "l";
};

function Frame(props: Frame & { kind: string; closable?: boolean }) {
  const { open, onClose, title, kind, size = "m", closable = true } = props;
  const [box, setBox] = useState<HTMLDialogElement | null>(null);
  const heading = useId();
  useEffect(() => {
    if (!box) return;
    if (open && !box.open) box.showModal();
    if (!open && box.open) box.close();
  }, [open, box]);
  return (
    <dialog
      ref={setBox}
      className={`ui-dialog is-${kind} is-${size}`}
      aria-labelledby={heading}
      onClose={(event) => event.target === box && onClose()}
      onPointerDown={(event) => event.target === box && box.close()}
    >
      {open && (
        <Layer value={box}>
          <div className="ui-dialog-in">
            <header>
              <h2 id={heading}>{title}</h2>
              {closable && <IconButton icon="close" label="Close" onClick={() => box?.close()} />}
            </header>
            <div className="ui-dialog-body">{props.children}</div>
            {props.footer && <footer>{props.footer}</footer>}
          </div>
        </Layer>
      )}
    </dialog>
  );
}

/** In the middle of the page. On a phone it comes from the bottom. */
export const Dialog = (props: Frame) => <Frame {...props} kind="middle" />;
/** Beside the page, and from the bottom on a phone. For a person, a menu or filters. */
export const Sheet = (props: Frame) => <Frame {...props} kind="side" />;

/**
 * Ask before something that cannot be undone. The first focus is on the safe choice.
 * `prepare` reads what would happen. It is read again when that was out of date.
 *
 *   <ConfirmDialog
 *     open={(start, busy) => <Button look="soft" busy={busy} onClick={start}>Leave</Button>}
 *     title="Leave this community?"
 *     prepare={() => get<Leaving>(`${space.api}/me/leaving`)}
 *     body={(found) => <p>{count(found.sessions_cancelled, "session")} will be cancelled.</p>}
 *     confirm="Leave"
 *     act={() => remove(`${space.api}/members/${me}`)}
 *   />
 */
export function ConfirmDialog<T = undefined>(props: {
  open: (start: () => void, busy: boolean) => ReactNode;
  title: ReactNode;
  prepare?: () => Promise<T>;
  body?: (found: T) => ReactNode;
  confirm: string;
  /** The safe choice, in words that fit the question. */
  keep?: string;
  /** Leave out the dangerous button, because the action would be refused. */
  impossible?: (found: T) => boolean;
  /** Not dangerous after all. */
  harmless?: boolean;
  act: (found: T, data: FormData) => Promise<unknown>;
}) {
  const { prepare, act } = props;
  const safe = useRef<HTMLButtonElement>(null);
  const form = useId();
  const [found, setFound] = useState<{ value: T }>();
  const { busy, error, run, clear } = useAction();
  const read = async () => setFound({ value: (await prepare?.()) as T });
  useEffect(() => {
    if (found) safe.current?.focus();
  }, [found]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!found || busy) return;
    const data = new FormData(event.currentTarget);
    const done = await run(async () => {
      try {
        await act(found.value, data);
      } catch (problem) {
        // Show the new state, and ask again.
        if (problem instanceof Refusal && problem.code === "out_of_date") await read();
        throw problem;
      }
    });
    if (done) setFound(undefined);
  }
  const stop = found && props.impossible?.(found.value);
  return (
    <>
      {props.open(() => void run(read), busy && !found)}
      {!found && <Refused error={error} />}
      <Frame
        kind="middle"
        size="s"
        closable={false}
        open={Boolean(found)}
        onClose={() => {
          setFound(undefined);
          clear();
        }}
        title={props.title}
        footer={
          <>
            <Button look="soft" ref={safe} onClick={() => setFound(undefined)}>
              {stop ? "Close" : (props.keep ?? "Go back")}
            </Button>
            {!stop && (
              <Button
                type="submit"
                form={form}
                look={props.harmless ? "main" : "danger"}
                busy={busy}
              >
                {props.confirm}
              </Button>
            )}
          </>
        }
      >
        {found && (
          <form id={form} className="ui-confirm" onSubmit={(event) => void submit(event)}>
            {props.body?.(found.value)}
            <Refused error={error} />
          </form>
        )}
      </Frame>
    </>
  );
}
