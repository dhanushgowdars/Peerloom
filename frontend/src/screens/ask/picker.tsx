// Choose a start and a length: in a month, or in a week drawn to scale.
import { type ReactNode, useState } from "react";
import {
  addDays,
  cityOf,
  clock,
  type Day,
  dayKey,
  dayName,
  moment,
  monday,
  read,
  sameDay,
} from "../../lib/time";
import { type Block, Icon, IconButton, MonthCalendar, Segmented, usePhone, WeekGrid } from "../../ui";
import { after, byDay, type Interval, overlaps, startsIn } from "./times";
import "./picker.css";

export type View = "month" | "week";
export type Plan = Interval & { key: string; text: string };
/** Every start of a day, for any other time. */
const QUARTERS = Array.from({ length: 96 }, (_, i) => i * 15);
const LENGTHS = ["30", "45", "60", "90"];

export function TimePicker(props: {
  /** The first name of the other person. */
  name: string;
  zone: string;
  shared: Interval[];
  /** My own free time, so that a week can show it. */
  mine?: Interval[];
  /** Sessions that I have already. */
  plans?: Plan[];
  value: Date;
  minutes: number;
  /** How much time in a row is needed. A swap needs room for both halves. */
  whole?: number;
  onChange: (at: Date) => void;
  onMinutes: (minutes: number) => void;
  view: View;
  onView: (view: View) => void;
  /** Words for the length, such as "Minutes each". */
  lengthLabel?: string;
  /** Above the day, for example which half of a swap this is. */
  before?: ReactNode;
}) {
  const { name, zone, shared, value, minutes, onChange, view } = props;
  const phone = usePhone();
  const plans = props.plans ?? [];
  const whole = props.whole ?? minutes;
  const today = read(new Date(), zone);
  const at = read(value, zone);
  const starts = startsIn(shared, whole, plans);
  const on = (day: Day) => starts.filter((one) => sameDay(read(one, zone), day));
  const freeOn = new Map<number, { from: number; to: number }[]>();
  for (const one of shared.flatMap((some) => byDay(some, zone)))
    freeOn.set(dayKey(one.day), [...(freeOn.get(dayKey(one.day)) ?? []), one]);
  const ranges = (day: Day) => freeOn.get(dayKey(day)) ?? [];
  const pickDay = (day: Day) => {
    // On a day without shared time, the clock stays where it is, because any time can be asked for.
    const same = moment(day, at.minutes, zone);
    const soon = moment(day, Math.min(Math.ceil((today.minutes + 60) / 30) * 30, 1410), zone);
    onChange(on(day)[0] ?? (same > new Date() ? same : soon));
  };
  const chosen = { from: value, to: after(value, minutes) };
  const free = ranges(at);
  const clash = plans.find((plan) => overlaps(plan, chosen));
  const isShared = shared.some((one) => one.from <= chosen.from && chosen.to <= one.to);
  // A long free day has many starts. Those around the chosen one are shown, and the list has all.
  const all = on(at);
  const shown = phone || props.before ? 6 : 9;
  const page = Math.floor(Math.max(0, all.findIndex((one) => +one === +value)) / shown) * shown;
  const near = all.slice(Math.max(0, Math.min(page, all.length - shown)), page + shown);
  const [other, setOther] = useState(!LENGTHS.includes(String(minutes)));

  return (
    <div className="pick">
      <section className="pick-days" aria-label="Choose a day">
        <div className="pick-view">
          <Segmented
            label="Show"
            value={view}
            onChange={props.onView}
            options={[
              { value: "month", label: "Month", icon: "month" },
              { value: "week", label: "Week", icon: "calendar" },
            ]}
          />
        </div>
        {view === "month" ? (
          <MonthCalendar
            value={at}
            onChange={pickDay}
            today={today}
            marked={(day) => ranges(day).length > 0}
            markSays="both free"
          />
        ) : (
          <WeekView {...props} plans={plans} whole={whole} starts={starts} />
        )}
        <p className="pick-key">
          {shared.length > 0 && (
            <span>
              <i className="is-shared" /> You are both free
            </span>
          )}
          {view === "week" && !phone && Boolean(props.mine?.length) && (
            <span>
              <i className="is-mine" /> Only you are known to be free
            </span>
          )}
          {view === "week" && plans.length > 0 && (
            <span>
              <i className="is-plan" /> Your sessions
            </span>
          )}
          <span>Times in {cityOf(zone)}</span>
        </p>
      </section>

      <section className="pick-time" aria-label="Choose a time">
        {props.before}
        <h2>{dayName(at, { weekday: "long", day: "numeric", month: "short" })}</h2>
        <p className="soft">
          {free.length
            ? `You are both free ${free
                .map(({ from, to }) =>
                  to - from === 1440 ? "all day" : `${clock(from)} to ${clock(to % 1440)}`,
                )
                .join(", ")}`
            : `${name} is not known to be free on this day. You can still ask.`}
        </p>
        <p className="pick-label" aria-hidden="true">
          {props.lengthLabel ?? "Length"} in minutes
        </p>
        <Segmented
          label={`${props.lengthLabel ?? "Length"} in minutes`}
          wide
          value={other ? "other" : String(minutes)}
          onChange={(next) => {
            setOther(next === "other");
            if (next !== "other") props.onMinutes(Number(next));
          }}
          options={[
            ...LENGTHS.map((one) => ({
              value: one,
              label: one,
            })),
            { value: "other", label: "Other" },
          ]}
        />
        {other && (
          <label className="pick-exact">
            Minutes, 15 to 180
            <input
              className="ui-input"
              type="number"
              min={15}
              max={180}
              step={5}
              defaultValue={minutes}
              onChange={(event) => {
                const next = event.target.valueAsNumber;
                if (next >= 15 && next <= 180) props.onMinutes(Math.round(next));
              }}
            />
          </label>
        )}
        {on(at).length > 0 && (
          <div className="pick-starts" role="group" aria-label="Start">
            {near.map((one) => (
              <button
                key={+one}
                type="button"
                aria-pressed={+one === +value}
                onClick={() => onChange(one)}
              >
                {clock(read(one, zone).minutes)}
              </button>
            ))}
          </div>
        )}
        {free.length > 0 && on(at).length === 0 && (
          <p>No start with this length fits. Choose a shorter one, or a start of your own.</p>
        )}
        <label className="pick-exact">
          {on(at).length ? "Another start" : "Start"}
          <span className="ui-with-end">
            <select
              className="ui-input"
              value={at.minutes}
              onChange={(event) => onChange(moment(at, Number(event.target.value), zone))}
            >
              {[...new Set([...QUARTERS, at.minutes])]
                .sort((a, b) => a - b)
                .map((one) => (
                  <option key={one} value={one}>
                    {clock(one)}
                  </option>
                ))}
            </select>
            <span className="ui-end">
              <Icon name="down" />
            </span>
          </span>
        </label>
        {clash ? (
          <p className="pick-warn">
            <Icon name="warn" size={18} /> You have a session then: {clash.text}
          </p>
        ) : value <= new Date() ? (
          <p className="pick-warn">
            <Icon name="warn" size={18} /> This time has passed. Choose a later one.
          </p>
        ) : (
          free.length > 0 &&
          !isShared && (
            <p className="pick-warn">
              <Icon name="info" size={18} /> {name} is not known to be free for all of it. You can
              still ask.
            </p>
          )
        )}
      </section>
    </div>
  );
}

function WeekView(props: {
  zone: string;
  shared: Interval[];
  mine?: Interval[];
  plans: Plan[];
  value: Date;
  minutes: number;
  whole: number;
  starts: Date[];
  onChange: (at: Date) => void;
}) {
  const { zone, shared, mine = [], plans, value, minutes, starts, onChange } = props;
  const phone = usePhone();
  const today = read(new Date(), zone);
  const [first, setFirst] = useState(monday(read(value, zone)));
  const last = addDays(first, 6);
  const inWeek = (day: Day) => dayKey(day) >= dayKey(first) && dayKey(day) <= dayKey(last);
  const label = (from: number, to: number) => `${clock(from)} to ${clock(to % 1440)}`;

  // One start after another, so that each is a target of its own. The others are beside the week.
  const steps: Date[] = [];
  for (const start of starts) {
    const before = steps.at(-1);
    if (!before || +start - +before >= minutes * 60_000 || !sameDay(read(before, zone), read(start, zone)))
      steps.push(start);
  }
  const draw = (all: Interval[], tone: Block["tone"], key: string, says: string): Block[] =>
    all
      .flatMap((one) => byDay(one, zone))
      .filter((one) => inWeek(one.day))
      .map((one) => ({
        ...one,
        key: `${key}${dayKey(one.day)}-${one.from}`,
        tone,
        label: `${says}, ${label(one.from, one.to)}`,
        text: "",
      }));
  const blocks: Block[] = [
    ...(phone ? [] : draw(mine, "mine", "m", "You are free")),
    ...(phone ? [] : draw(shared, "shared", "s", "You are both free")),
    ...plans.flatMap((plan) =>
      draw([plan], "plan", plan.key, plan.text).map((one) => ({ ...one, text: plan.text })),
    ),
    ...steps.flatMap((start) =>
      byDay({ from: start, to: after(start, minutes) }, zone)
        .slice(0, 1)
        .filter((one) => inWeek(one.day))
        .map((one) => ({
          ...one,
          key: `p${+start}`,
          tone: "shared" as const,
          text: phone ? "You are both free" : clock(one.from),
          label: `${dayName(one.day)}, ${label(one.from, one.to)}, both free`,
          onPick: () => onChange(start),
          pressed: +start === +value,
        })),
    ),
  ];
  if (!steps.some((start) => +start === +value))
    blocks.push(
      ...draw([{ from: value, to: after(value, minutes) }], "chosen", "c", "Chosen").map((one) => ({
        ...one,
        text: phone ? "Your choice" : clock(one.from),
      })),
    );
  // At least six hours, so that an empty week still looks like one.
  const from = Math.max(0, Math.min(16 * 60, ...blocks.map((block) => block.from)) - 60);
  const to = Math.min(1440, Math.max(from + 300, ...blocks.map((block) => block.to)) + 60);
  const short = { day: "numeric", month: "short" } as const;
  return (
    <div className="pick-week">
      <div className="pick-week-head">
        <h3 aria-live="polite">
          {dayName(first, first.month === last.month ? { day: "numeric" } : short)} to{" "}
          {dayName(last, short)}
        </h3>
        <IconButton
          icon="left"
          look="well"
          label="Week before"
          disabled={dayKey(first) <= dayKey(today)}
          onClick={() => setFirst(addDays(first, -7))}
        />
        <IconButton
          icon="right"
          look="well"
          label="Next week"
          disabled={+moment(first, 0, zone) > Date.now() + 83 * 86_400_000}
          onClick={() => setFirst(addDays(first, 7))}
        />
      </div>
      <WeekGrid
        start={first}
        zone={zone}
        blocks={blocks}
        opens={Math.floor(from / 60) * 60}
        shuts={Math.ceil(to / 60) * 60}
      />
    </div>
  );
}
