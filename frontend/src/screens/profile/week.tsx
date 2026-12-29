// A week to paint: seven days below each other, the hours from left to right. With a mouse, drag.
// By touch or with the keyboard, press the first and the last half hour. On a phone each day has
// four large parts, because half an hour would be smaller than a finger.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Refusal } from "../../lib/api";
import { count, DAYS, listOf } from "../../lib/names";
import { clock, toMinutes, zoneName } from "../../lib/time";
import type { Slot } from "../../types";
import {
  Button,
  ConfirmDialog,
  Dialog,
  FilterChip,
  Form,
  Icon,
  IconButton,
  Refused,
  say,
  Select,
  SubmitButton,
  TextField,
  usePhone,
} from "../../ui";
import type { useWeek } from "./saving";
import "./week.css";

const STEP = 30;
const DAY_END = 24 * 60;
const PARTS = [
  { name: "Morning", from: 360, to: 720 },
  { name: "Afternoon", from: 720, to: 1020 },
  { name: "Evening", from: 1020, to: 1320 },
  { name: "Night", from: 1320, to: 1440 },
];
/** Each says its times, because nobody's evening is the same. */
const QUICK = [
  { name: "Weekday evenings", days: [0, 1, 2, 3, 4], from: 1080, to: 1260 },
  { name: "Weekend mornings", days: [5, 6], from: 600, to: 780 },
  { name: "Weekend afternoons", days: [5, 6], from: 840, to: 1080 },
];

const from = (slot: Slot) => toMinutes(slot.start);
const until = (slot: Slot) => toMinutes(slot.end);

/** Add or take away a stretch of one day, and join stretches that touch. */
export function paint(slots: Slot[], day: number, a: number, b: number, add: boolean): Slot[] {
  const others = slots.filter((slot) => slot.weekday !== day);
  const today = slots
    .filter((slot) => slot.weekday === day)
    .map((slot) => [from(slot), until(slot)] as [number, number]);
  let next: [number, number][] = [];
  if (add)
    for (const part of [...today, [a, b] as [number, number]].sort((x, y) => x[0] - y[0])) {
      const before = next.at(-1);
      if (before && part[0] <= before[1]) before[1] = Math.max(before[1], part[1]);
      else next.push([...part]);
    }
  else
    next = today.flatMap(([start, stop]) =>
      (
        [
          [start, Math.min(stop, a)],
          [Math.max(start, b), stop],
        ] as [number, number][]
      ).filter(([x, y]) => x < y),
    );
  return [
    ...others,
    ...next.map(([start, stop]) => ({ weekday: day, start: clock(start), end: clock(stop) })),
  ].sort((x, y) => x.weekday - y.weekday || x.start.localeCompare(y.start));
}

const covered = (slots: Slot[], day: number, a: number, b: number) =>
  slots
    .filter((slot) => slot.weekday === day)
    .reduce(
      (sum, slot) => sum + Math.max(0, Math.min(until(slot), b) - Math.max(from(slot), a)),
      0,
    ) /
  (b - a);

/** "Monday and Thursday" with "19:00 to 20:30": days that have the same time, together. */
export function weekWords(slots: Slot[]) {
  const groups = new Map<string, number[]>();
  for (const slot of slots) {
    const time = `${slot.start} to ${slot.end === "24:00" ? "midnight" : slot.end}`;
    groups.set(time, [...(groups.get(time) ?? []), slot.weekday]);
  }
  return [...groups].map(([time, days]) => {
    const all = days.join("");
    const words =
      all === "01234"
        ? "Every weekday"
        : all === "56"
          ? "The weekend"
          : all === "0123456"
            ? "Every day"
            : listOf(days.map((day) => DAYS[day] ?? ""));
    return { time, days: words };
  });
}
export const hoursOf = (slots: Slot[]) => {
  const all = slots.reduce((sum, slot) => sum + until(slot) - from(slot), 0) / 60;
  return count(Math.round(all * 10) / 10, "hour");
};

/** The whole part: quick choices, the week, and exact times. */
export function WeekEditor({ of, fixed }: { of: ReturnType<typeof useWeek>; fixed?: boolean }) {
  const { shown, change, error } = of;
  const phone = usePhone();
  const [exact, setExact] = useState(false);
  if (!shown) return null;
  const { slots, time_zone } = shown;
  const set = (next: Slot[]) => change({ slots: next });
  const stroke = (day: number, a: number, b: number, add: boolean) =>
    void set(paint(slots, day, a, b, add));
  return (
    <div className="profile-week">
      {!fixed && (
        <div className="profile-week-quick" role="group" aria-label="Quick choices">
          {QUICK.map((one) => {
            const on = one.days.every((day) => covered(slots, day, one.from, one.to) === 1);
            return (
              <FilterChip
                key={one.name}
                on={on}
                onChange={(add) =>
                  void set(
                    one.days.reduce((all, day) => paint(all, day, one.from, one.to, add), slots),
                  )
                }
              >
                <span>
                  {one.name}
                  <small>
                    {" "}
                    {clock(one.from)} to {clock(one.to)}
                  </small>
                </span>
              </FilterChip>
            );
          })}
        </div>
      )}
      {phone ? (
        <Parts slots={slots} fixed={fixed} stroke={stroke} />
      ) : (
        <Grid slots={slots} fixed={fixed} stroke={stroke} />
      )}
      <Refused error={error} />
      <div className="profile-week-foot">
        <p className="soft">Times in {zoneName(time_zone)}</p>
        {!fixed && (
          <div>
            <Button look="text" onClick={() => setExact(true)}>
              {slots.length ? "See or add exact times" : "Add an exact time"}
            </Button>
            {slots.length > 0 && (
              <ConfirmDialog
                open={(start) => (
                  <Button look="text" onClick={start}>
                    Clear my week
                  </Button>
                )}
                title="Clear your week?"
                body={() => <p>{count(slots.length, "time")} will be removed.</p>}
                confirm="Clear my week"
                act={async () => {
                  if (await set([])) say("Week cleared.");
                }}
              />
            )}
          </div>
        )}
      </div>
      <Dialog open={exact} onClose={() => setExact(false)} title="Exact times" size="m">
        <ul className="profile-week-list" aria-label="Your free time">
          {slots.map((slot) => (
            <li key={`${slot.weekday}${slot.start}`}>
              <b>{DAYS[slot.weekday]}</b> {slot.start} to {slot.end}
              <IconButton
                icon="trash"
                label={`Remove ${DAYS[slot.weekday]} ${slot.start}`}
                onClick={() => void set(slots.filter((one) => one !== slot))}
              />
            </li>
          ))}
        </ul>
        <Form
          label="Add free time"
          done="Free time added."
          keep
          className="profile-week-exact"
          action={async (data) => {
            const [day, a, b] = [
              Number(data.get("day")),
              toMinutes(String(data.get("start"))),
              toMinutes(String(data.get("end"))),
            ];
            if (b <= a)
              throw new Refusal(
                0,
                "end_first",
                "The end must be after the start. Split a night across two days.",
              );
            if (!(await set(paint(slots, day, a, b, true))))
              throw new Refusal(0, "not_added", "This time was not added.");
          }}
        >
          <Select
            name="day"
            label="Day"
            options={DAYS.map((label, value) => ({ value, label }))}
          />
          <TextField name="start" label="From" type="time" required />
          <TextField name="end" label="Until" type="time" required />
          <SubmitButton>Add free time</SubmitButton>
        </Form>
        <Refused error={error} />
      </Dialog>
    </div>
  );
}

type Draws = {
  slots: Slot[];
  fixed?: boolean;
  stroke: (day: number, from: number, to: number, add: boolean) => void;
};

function Parts({ slots, fixed, stroke }: Draws) {
  return (
    <table className="profile-parts">
      <caption className="unseen">Free time each week</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="unseen">Day</span>
          </th>
          {PARTS.map((part) => (
            <th key={part.name} scope="col">
              {part.name}
              <small>
                {part.from / 60} to {part.to / 60}
              </small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {DAYS.map((name, day) => (
          <tr key={name}>
            <th scope="row">
              <span aria-hidden="true">{name.slice(0, 3)}</span>
              <span className="unseen">{name}</span>
            </th>
            {PARTS.map((part) => {
              const much = covered(slots, day, part.from, part.to);
              const inside = slots
                .filter((s) => s.weekday === day)
                .map((s) => [Math.max(from(s), part.from), Math.min(until(s), part.to)])
                .filter(([a = 0, b = 0]) => a < b);
              const width = part.to - part.from;
              return (
                <td key={part.name}>
                  <button
                    type="button"
                    disabled={fixed}
                    aria-pressed={much === 1 ? true : much > 0 ? "mixed" : false}
                    aria-label={`${name} ${part.name.toLowerCase()}`}
                    onClick={() => stroke(day, part.from, part.to, much < 1)}
                  >
                    {inside.map(([a = 0, b = 0]) => (
                      <i
                        key={a}
                        style={{
                          left: `${((a - part.from) / width) * 100}%`,
                          width: `${((b - a) / width) * 100}%`,
                        }}
                      />
                    ))}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Grid({ slots, fixed, stroke }: Draws) {
  // The first of two presses, or the start of a drag.
  const [start, setStart] = useState<{ day: number; at: number; add: boolean }>();
  const [stop, setStop] = useState<number>();
  const [focus, setFocus] = useState({ day: 0, at: 18 * 60 });
  const [night, setNight] = useState(false);
  const dragging = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const early = slots.some((slot) => from(slot) < 360);
  const top = night || early ? 0 : 360;
  const cells = Array.from({ length: (DAY_END - top) / STEP }, (_, n) => top + n * STEP);
  const part = (minutes: number) => `${((minutes - top) / (DAY_END - top)) * 100}%`;
  const range = start && {
    from: Math.min(start.at, stop ?? start.at),
    to: Math.max(start.at, stop ?? start.at) + STEP,
  };
  const clear = () => {
    dragging.current = false;
    setStart(undefined);
    setStop(undefined);
  };
  useEffect(() => {
    const up = () => {
      if (!dragging.current || !start || !range) return;
      stroke(start.day, range.from, range.to, start.add);
      clear();
    };
    addEventListener("pointerup", up);
    addEventListener("pointercancel", clear);
    return () => {
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", clear);
    };
  });
  const isFree = (day: number, at: number) => covered(slots, day, at, at + STEP) > 0;

  function press(day: number, at: number) {
    if (start?.day === day) {
      stroke(day, Math.min(start.at, at), Math.max(start.at, at) + STEP, start.add);
      clear();
    } else {
      setStart({ day, at, add: !isFree(day, at) });
      setStop(at);
    }
  }
  function onKey(event: KeyboardEvent) {
    const move = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -STEP],
      ArrowRight: [0, STEP],
    }[event.key];
    if (event.key === "Escape") clear();
    if (!move) return;
    event.preventDefault();
    const day = Math.min(6, Math.max(0, focus.day + (move[0] ?? 0)));
    const at = Math.min(DAY_END - STEP, Math.max(top, focus.at + (move[1] ?? 0)));
    setFocus({ day, at });
    if (start?.day === day) setStop(at);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${day}-${at}"]`)?.focus();
  }
  return (
    <div className={fixed ? "profile-grid is-fixed" : "profile-grid"}>
      {!fixed && (
        <p className="unseen" id="profile-week-help">
          Use the arrow keys, and press Enter at the first and at the last half hour.
        </p>
      )}
      <p className="profile-grid-says" role="status">
        {start && !dragging.current
          ? `From ${DAYS[start.day]} ${clock(start.at)}. Now choose the last half hour.`
          : fixed
            ? ""
            : "Drag over the hours when you are free. Drag over them again to remove them."}
      </p>
      <div className="profile-grid-hours" aria-hidden="true">
        {cells
          .filter((at) => at % 180 === 0)
          .map((at) => (
            <span key={at} style={{ left: part(at) }}>
              {clock(at)}
            </span>
          ))}
      </div>
      <div
        ref={grid}
        role="grid"
        aria-label="Free time each week"
        aria-describedby={fixed ? undefined : "profile-week-help"}
        aria-multiselectable="true"
        aria-readonly={fixed}
        onKeyDown={onKey}
      >
        {DAYS.map((name, day) => (
          <div key={name} role="row" className="profile-grid-day">
            <span role="rowheader" aria-label={name}>
              {name.slice(0, 3)}
            </span>
            <div role="presentation" className="profile-grid-track">
              {cells.map((at) => {
                const on = isFree(day, at);
                const drawn = start?.day === day && range && at >= range.from && at < range.to;
                return (
                  <button
                    key={at}
                    type="button"
                    role="gridcell"
                    data-cell={`${day}-${at}`}
                    data-hour={at % 60 === 0 || undefined}
                    disabled={fixed}
                    aria-label={`${name} ${clock(at)}`}
                    aria-selected={drawn ? start.add : on}
                    className={drawn ? (start.add ? "is-drawn" : "is-erased") : undefined}
                    tabIndex={focus.day === day && focus.at === at ? 0 : -1}
                    onFocus={() => setFocus({ day, at })}
                    onPointerDown={(event) => {
                      if (event.pointerType !== "mouse" || event.button !== 0) return;
                      dragging.current = true;
                      setStart({ day, at, add: !on });
                      setStop(at);
                    }}
                    onPointerEnter={() => dragging.current && setStop(at)}
                    onClick={(event) => {
                      // A mouse has painted already. This is for touch and the keyboard.
                      if ((event.nativeEvent as PointerEvent).pointerType !== "mouse")
                        press(day, at);
                    }}
                  />
                );
              })}
              {slots
                .filter((slot) => slot.weekday === day)
                .map((slot) => (
                  <span
                    key={slot.start}
                    aria-hidden="true"
                    className="profile-grid-free"
                    style={{
                      left: part(from(slot)),
                      width: `${((until(slot) - from(slot)) / (DAY_END - top)) * 100}%`,
                    }}
                  >
                    {until(slot) - from(slot) >= 150 && (
                      <b>
                        {slot.start} to {slot.end}
                      </b>
                    )}
                  </span>
                ))}
            </div>
          </div>
        ))}
      </div>
      {!early && !fixed && (
        <button type="button" className="profile-grid-night" onClick={() => setNight(!night)}>
          <Icon name={night ? "right" : "left"} size={16} />{" "}
          {night ? "Begin at 6:00" : "Show the hours before 6:00"}
        </button>
      )}
    </div>
  );
}
