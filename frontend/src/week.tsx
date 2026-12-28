// A week to paint with a mouse, with two taps on a phone, or with the keyboard.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { put } from "./api";
import type { Slot, Week } from "./types";
import { Confirm, count, DAYS, Form, HERE, Problem, say, useAction, zoneName } from "./ui";

const STEP = 30;
const EARLIEST = 6 * 60;
const DAY_END = 24 * 60;

const toMinutes = (clock: string) => {
  const [hour = 0, minute = 0] = clock.split(":").map(Number);
  return hour * 60 + minute;
};
const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Add or take away a stretch of one day, and join stretches that touch. */
export function change(slots: Slot[], day: number, from: number, to: number, add: boolean): Slot[] {
  const others = slots.filter((slot) => slot.weekday !== day);
  const today = slots
    .filter((slot) => slot.weekday === day)
    .map((slot) => [toMinutes(slot.start), toMinutes(slot.end)] as [number, number]);
  let next: [number, number][];
  if (add) {
    next = [];
    for (const part of [...today, [from, to] as [number, number]].sort((a, b) => a[0] - b[0])) {
      const last = next.at(-1);
      if (last && part[0] <= last[1]) last[1] = Math.max(last[1], part[1]);
      else next.push([...part]);
    }
  } else
    next = today.flatMap(([start, end]) =>
      (
        [
          [start, Math.min(end, from)],
          [Math.max(start, to), end],
        ] as [number, number][]
      ).filter(([a, b]) => a < b),
    );
  return [
    ...others,
    ...next.map(([start, end]) => ({ weekday: day, start: toClock(start), end: toClock(end) })),
  ].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
}

type Stroke = { day: number; from: number; to: number; add: boolean };

export function WeekPainter(props: { path: string; week: Week; onSaved: () => void }) {
  const [slots, setSlots] = useState(props.week.slots);
  const { busy, error, run } = useAction();
  const zone = slots.length ? props.week.time_zone : HERE;
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Show it at once. Saves go one after another, so the last change always wins. */
  function save(next: Slot[]): Promise<boolean> {
    const before = slots;
    setSlots(next);
    const job = queue.current.then(() =>
      run(() => put(props.path, { slots: next, time_zone: zone })).then((fine) => {
        if (fine) props.onSaved();
        else setSlots(before);
        return fine;
      }),
    );
    queue.current = job;
    return job;
  }
  async function saveOrThrow(next: Slot[]) {
    await queue.current;
    await put(props.path, { slots: next, time_zone: zone });
    setSlots(next);
    props.onSaved();
  }
  return (
    <div className="week-painter">
      <Grid
        slots={slots}
        busy={busy}
        paint={(s) => void save(change(slots, s.day, s.from, s.to, s.add))}
      />
      <Problem error={error} />
      <div className="week-words">
        <div>
          <h3>{slots.length ? "Your free time" : "Your week is empty"}</h3>
          <p className="soft small-text">These times are in {zoneName(zone)}.</p>
          {slots.length > 0 && (
            <>
              <ul className="plain slots">
                {slots.map((slot) => (
                  <li key={`${slot.weekday}${slot.start}`}>
                    <span>
                      {DAYS[slot.weekday]} {slot.start} to {slot.end}
                    </span>
                    <button
                      type="button"
                      className="btn text small"
                      aria-label={`Remove ${DAYS[slot.weekday]} ${slot.start}`}
                      disabled={busy}
                      onClick={() => void save(slots.filter((one) => one !== slot))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <Confirm
                small
                open="Clear my week"
                title="Clear your week?"
                confirm="Clear my week"
                prepare={async () => null}
                body={() => <p>{count(slots.length, "time")} will be removed.</p>}
                act={async () => {
                  await saveOrThrow([]);
                  say("Week cleared.");
                }}
              />
            </>
          )}
        </div>
        <div>
          <h3>Or enter exact times</h3>
          <Form
            label="Add free time"
            kind="quiet"
            done="Free time added."
            submit={(v) =>
              saveOrThrow([
                ...slots,
                { weekday: v.number("day"), start: v.text("start"), end: v.text("end") },
              ])
            }
          >
            <label>
              Day
              <select name="day">
                {DAYS.map((day, number) => (
                  <option key={day} value={number}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <div className="row">
              <label>
                From
                <input name="start" type="time" required />
              </label>
              <label>
                Until
                <input name="end" type="time" required />
              </label>
            </div>
          </Form>
        </div>
      </div>
    </div>
  );
}

function Grid(props: { slots: Slot[]; busy: boolean; paint: (stroke: Stroke) => void }) {
  const { slots, paint } = props;
  const [night, setNight] = useState(false);
  // The first of two presses, or the start of a mouse stroke.
  const [start, setStart] = useState<{ day: number; at: number; add: boolean }>();
  const [end, setEnd] = useState<number>();
  const [focus, setFocus] = useState({ day: 0, at: 18 * 60 });
  const dragging = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const top = night ? 0 : EARLIEST;
  const rows = Array.from({ length: (DAY_END - top) / STEP }, (_, n) => top + n * STEP);
  const early = slots.some((slot) => toMinutes(slot.start) < EARLIEST);
  useEffect(() => {
    if (early) setNight(true);
  }, [early]);

  const isFree = (day: number, at: number) =>
    slots.some(
      (slot) =>
        slot.weekday === day && toMinutes(slot.start) < at + STEP && toMinutes(slot.end) > at,
    );
  const range = start && {
    from: Math.min(start.at, end ?? start.at),
    to: Math.max(start.at, end ?? start.at) + STEP,
  };
  const clear = () => {
    dragging.current = false;
    setStart(undefined);
    setEnd(undefined);
  };
  useEffect(() => {
    const up = () => {
      if (!dragging.current || !start || !range) return;
      paint({ day: start.day, ...range, add: start.add });
      clear();
    };
    addEventListener("pointerup", up);
    addEventListener("pointercancel", clear);
    return () => {
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", clear);
    };
  });

  /** A tap, or Enter: the first press starts, and the second one on the same day finishes. */
  function press(day: number, at: number) {
    if (start && start.day === day) {
      paint({
        day,
        from: Math.min(start.at, at),
        to: Math.max(start.at, at) + STEP,
        add: start.add,
      });
      clear();
    } else {
      setStart({ day, at, add: !isFree(day, at) });
      setEnd(at);
    }
  }
  function onKey(event: KeyboardEvent) {
    const move = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    }[event.key];
    if (event.key === "Escape") clear();
    if (!move) return;
    event.preventDefault();
    const day = Math.min(6, Math.max(0, focus.day + (move[0] ?? 0)));
    const at = Math.min(DAY_END - STEP, Math.max(top, focus.at + (move[1] ?? 0)));
    setFocus({ day, at });
    if (start?.day === day) setEnd(at);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${day}-${at}"]`)?.focus();
  }
  return (
    <>
      <p className="soft hint" id="week-help">
        <span className="with-mouse">
          Drag over the times when you are free. Drag again to remove.
        </span>
        <span className="with-finger">
          Tap the first and then the last half hour of a free time.
        </span>{" "}
        With a keyboard, use the arrow keys, and press Enter at the start and at the end.
      </p>
      <p role="status" className="painter-status">
        {start && !dragging.current
          ? `From ${DAYS[start.day]} ${toClock(start.at)}. Now choose the last half hour.`
          : ""}
      </p>
      <div
        className="painter"
        role="grid"
        aria-label="Free time each week"
        aria-describedby="week-help"
        aria-multiselectable="true"
        ref={grid}
        onKeyDown={onKey}
      >
        <div role="row" className="painter-row painter-days">
          <span role="columnheader">
            <span className="unseen">Time</span>
          </span>
          {DAYS.map((day) => (
            <span key={day} role="columnheader" aria-label={day}>
              {day.slice(0, 3)}
            </span>
          ))}
        </div>
        {rows.map((at) => (
          <div key={at} role="row" className={`painter-row${at % 60 ? "" : " hour"}`}>
            <span role="rowheader" aria-label={toClock(at)}>
              {at % 120 === 0 && toClock(at)}
            </span>
            {DAYS.map((day, number) => {
              const on = isFree(number, at);
              const drawn = start?.day === number && range && at >= range.from && at < range.to;
              const tabbed = focus.day === number && focus.at === at;
              return (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  data-cell={`${number}-${at}`}
                  aria-label={`${day} ${toClock(at)}`}
                  aria-selected={drawn ? start.add : on}
                  className={drawn ? "drawn" : undefined}
                  tabIndex={tabbed ? 0 : -1}
                  onFocus={() => setFocus({ day: number, at })}
                  onPointerDown={(event) => {
                    if (event.pointerType !== "mouse" || event.button !== 0) return;
                    dragging.current = true;
                    setStart({ day: number, at, add: !on });
                    setEnd(at);
                  }}
                  onPointerEnter={() => {
                    if (dragging.current && start) setEnd(at);
                  }}
                  onClick={(event) => {
                    // The mouse has already painted. This is for touch and the keyboard.
                    const kind = (event.nativeEvent as globalThis.PointerEvent).pointerType;
                    if (kind !== "mouse") press(number, at);
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      {!early && (
        <button type="button" className="btn text small" onClick={() => setNight(!night)}>
          {night ? "Hide the night" : "Show the night too"}
        </button>
      )}
    </>
  );
}
