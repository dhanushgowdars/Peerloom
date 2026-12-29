// 26 weeks of learning. One colour, from light to dark, for how much a day gave. The same facts
// are always in a table too: on request for everyone, and at once for screen readers.
import { useState } from "react";
import type { Progress } from "../../contracts";
import { count, listOf } from "../../lib/names";
import { addDays, type Day, dayKey, dayName, monday } from "../../lib/time";
import { DataTable, Segmented, usePhone } from "../../ui";
import { KINDS, toDay, toText } from "./words";

const WEEKS = 26;
type Active = Progress["days"][number];

const stepOf = (xp: number) => (xp >= 60 ? 4 : xp >= 30 ? 3 : xp >= 10 ? 2 : 1);
const STEPS = ["No learning", "Up to 9 XP", "10 to 29 XP", "30 to 59 XP", "60 XP or more"];
const says = (one: Active) => listOf(one.kinds.map((kind) => KINDS[kind].short));

/** The days off inside the row of days that is still going on. They did not end it. */
export function restsIn(data: Progress): Set<string> {
  const active = new Set(data.days.map((one) => one.day));
  const rests = new Set<string>();
  const waiting: string[] = [];
  let day = toDay(data.today);
  let left = data.streak.current;
  // The first day that counts may be today or before. Nothing is older than the calendar.
  for (let i = 0; left > 0 && i < WEEKS * 7; i++, day = addDays(day, -1)) {
    const text = toText(day);
    if (active.has(text)) {
      left--;
      for (const one of waiting.splice(0)) rests.add(one);
    } else if (text !== data.today) waiting.push(text);
  }
  return rests;
}

export function ActivityCalendar({ data }: { data: Progress }) {
  const [view, setView] = useState<"calendar" | "table">("calendar");
  const [over, setOver] = useState<string>();
  const phone = usePhone();
  const today = toDay(data.today);
  const start = addDays(monday(today), -7 * (WEEKS - 1));
  const days = new Map(data.days.map((one) => [one.day, one]));
  const rests = restsIn(data);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(start, i * 7));
  // Half a year does not fit a phone in one piece. The older half is drawn if it holds anything.
  const [older, newer] = [weeks.slice(0, WEEKS / 2), weeks.slice(WEEKS / 2)];
  const hasOlder = data.days.some((one) => toDay(one.day) < newer[0]!);
  const parts = !phone ? [weeks] : hasOlder ? [older, newer] : [newer];
  const shown = over ?? undefined;
  const found = shown ? days.get(shown) : undefined;

  const table = (
    <DataTable
      caption="Days with learning in the last 26 weeks, newest first"
      rows={[...data.days].reverse()}
      keyOf={(one) => one.day}
      columns={[
        { key: "day", title: "Day", cell: (one) => dayName(toDay(one.day)) },
        {
          key: "what",
          title: "What you did",
          cell: (one) => capital(says(one)),
        },
        { key: "xp", title: "XP", align: "end", cell: (one) => one.xp },
      ]}
    />
  );
  return (
    <section className="progress-calendar" aria-label="Your last 26 weeks">
      <header>
        <h2>
          {data.days.length
            ? count(data.days.length, "day of learning", "days of learning")
            : "Your last 26 weeks"}
        </h2>
        {data.days.length > 0 && (
          <Segmented
            label="How to show the days"
            value={view}
            onChange={setView}
            options={[
              { value: "calendar", label: "Calendar", icon: "calendar" },
              { value: "table", label: "Table", icon: "table" },
            ]}
          />
        )}
      </header>
      {view === "table" ? (
        <div className="progress-table" tabIndex={0} role="region" aria-label="Table of days">
          {table}
        </div>
      ) : (
        <>
          <div aria-hidden="true" onPointerLeave={() => setOver(undefined)}>
            {parts.map((part) => (
              <Weeks
                key={dayKey(part[0]!)}
                weeks={part}
                today={today}
                days={days}
                rests={rests}
                over={shown}
                onOver={setOver}
              />
            ))}
            <div className="progress-under">
              <p>
                {shown ? (
                  <>
                    <b>{dayName(toDay(shown))}</b>{" "}
                    {found
                      ? `${found.xp} XP. You ${says(found)}.`
                      : rests.has(shown)
                        ? "A day off. It did not end the row."
                        : shown === data.today
                          ? "Nothing yet."
                          : "A day off."}
                  </>
                ) : data.days.length === 0 ? (
                  "Each day of learning gets a colour here."
                ) : (
                  `${phone ? "Press" : "Point at"} a day to see what you did.`
                )}
              </p>
              <ul className="progress-key">
                <li>Less</li>
                {STEPS.map((step, i) => (
                  <li key={step} title={step}>
                    <i className={`progress-day is-${i}`} />
                  </li>
                ))}
                <li>More</li>
                {rests.size > 0 && (
                  <li>
                    <i className="progress-day is-0 is-rest" /> Day off inside the row
                  </li>
                )}
              </ul>
            </div>
          </div>
          {data.days.length > 0 && <div className="unseen">{table}</div>}
        </>
      )}
    </section>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Weeks(props: {
  weeks: Day[];
  today: Day;
  days: Map<string, Active>;
  rests: Set<string>;
  over?: string;
  onOver: (day: string) => void;
}) {
  const { weeks, today, days, rests, over, onOver } = props;
  return (
    <div className="progress-weeks">
      <span />
      {weeks.map((week, i) => {
        const before = weeks[i - 1];
        const fresh = before ? before.month !== week.month : true;
        // A name needs about three columns, so one at the very end or beside another is left out.
        const next = weeks[i + 1];
        const crowded = i === 0 && next && next.month !== week.month;
        return (
          <span key={dayKey(week)} className="progress-month">
            {fresh && !crowded && i < weeks.length - 1 && dayName(week, { month: "short" })}
          </span>
        );
      })}
      {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name, weekday) => (
        <Line key={name} name={weekday % 2 ? "" : name}>
          {weeks.map((week) => {
            const day = addDays(week, weekday);
            if (dayKey(day) > dayKey(today)) return <span key={dayKey(day)} />;
            const text = toText(day);
            const found = days.get(text);
            const is = [
              "progress-day",
              `is-${found ? stepOf(found.xp) : 0}`,
              rests.has(text) && "is-rest",
              dayKey(day) === dayKey(today) && "is-today",
              over === text && "is-over",
            ];
            return (
              <i
                key={text}
                className={is.filter(Boolean).join(" ")}
                onPointerEnter={() => onOver(text)}
                onPointerDown={() => onOver(text)}
              />
            );
          })}
        </Line>
      ))}
    </div>
  );
}

const Line = (props: { name: string; children: React.ReactNode }) => (
  <>
    <span className="progress-weekday">{props.name}</span>
    {props.children}
  </>
);
