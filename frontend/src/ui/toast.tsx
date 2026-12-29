import { useEffect, useRef, useSyncExternalStore } from "react";
import { Icon } from "./icon";
import "./toast.css";

type Message = { id: number; text: string; undo?: () => unknown };
let messages: Message[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const set = (next: Message[]) => {
  messages = next;
  for (const listener of listeners) listener();
};
const close = (id: number) => set(messages.filter((message) => message.id !== id));
const wait = (message: Message) => {
  clearTimeout(timers.get(message.id));
  // Someone who wants to undo needs time to read, to decide and to get there.
  const time = message.undo ? 10_000 : 5000;
  timers.set(message.id, setTimeout(close, time, message.id));
};

/**
 * Confirm a small success, without interrupting. Never for a failure: that stays on the page.
 *
 *   say("Removed Python.", { undo: () => post(...) });
 */
export function say(text: string, more: { undo?: () => unknown } = {}) {
  const message = { id: nextId++, text, ...more };
  set([...messages.slice(-1), message]);
  wait(message);
}

/** Once for each page, in the shell. */
export function Toasts() {
  const box = useRef<HTMLDivElement>(null);
  const shown = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => messages,
  );
  useEffect(() => {
    // Shown again, so that it lies over a dialog that was opened later.
    box.current?.hidePopover();
    if (shown.length) box.current?.showPopover();
  }, [shown]);
  const hold = () => shown.forEach((message) => clearTimeout(timers.get(message.id)));
  const release = () => shown.forEach(wait);
  return (
    <div className="ui-toasts-live" role="status">
      <div
        ref={box}
        popover="manual"
        className="ui-toasts"
        onPointerEnter={hold}
        onPointerLeave={release}
        onFocus={hold}
        onBlur={release}
      >
        {shown.map((message) => (
          <p key={message.id} className="ui-toast">
            <Icon name="check" size={18} />
            {message.text}
            {message.undo && (
              <button
                type="button"
                onClick={() => {
                  close(message.id);
                  void message.undo?.();
                }}
              >
                Undo
              </button>
            )}
          </p>
        ))}
      </div>
    </div>
  );
}
