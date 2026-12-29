import { cityOf, clock, dayName, dayWord, read, sameClock, sameDay, span } from "../lib/time";
import { Icon } from "./icon";
import "./time.css";

/** "Friday 1 January, 18:00 to 19:00", always in the zone of the profile. */
export function When(props: { from: string; to?: string; zone: string; short?: boolean }) {
  const { from, to, zone, short } = props;
  const style = short
    ? ({ weekday: "short", day: "numeric", month: "short" } as const)
    : undefined;
  return (
    <time dateTime={from}>
      {dayWord(from, zone, style)},{" "}
      {to ? span(from, to, zone) : clock(read(from, zone).minutes)}
    </time>
  );
}

/**
 * A time for two people. When their clocks differ, both times are shown, each with its place.
 * A different date is said too, because "tomorrow" is not the same everywhere.
 */
export function TimeRange(props: {
  from: string;
  to: string;
  zone: string;
  other?: { name: string; zone: string };
}) {
  const { from, to, zone, other } = props;
  const mine = (
    <b>
      <When from={from} to={to} zone={zone} />
    </b>
  );
  if (!other)
    return (
      <div className="ui-range">
        <p>{mine}</p>
      </div>
    );
  if (sameClock(zone, other.zone, from))
    return (
      <div className="ui-range">
        <p>
          {mine}
          <span className="ui-range-same">
            <Icon name="clock" size={16} /> The same time for {other.name}
          </span>
        </p>
      </div>
    );
  const theirs = read(from, other.zone);
  const otherDay = !sameDay(read(from, zone), theirs);
  return (
    <div className="ui-range">
      <p>
        {mine}
        <span>Your time, {cityOf(zone)}</span>
      </p>
      <p>
        <b>
          {otherDay && `${dayName(theirs)}, `}
          {span(from, to, other.zone)}
        </b>
        <span>
          For {other.name}, {cityOf(other.zone)}
        </span>
      </p>
    </div>
  );
}

/** The day as a small block, for scanning a list. Hidden from screen readers: add a `When`. */
export function DayBlock({ at, zone }: { at: string; zone: string }) {
  const day = read(at, zone);
  return (
    <span className="ui-day" aria-hidden="true">
      {dayName(day, { weekday: "short" })}
      <b>{day.date}</b>
      {dayName(day, { month: "short" })}
    </span>
  );
}

/** The last days, oldest first. A full dot is a day with learning. The last one is today. */
export function StreakDots(props: { days: { day: string; active: boolean }[]; label: string }) {
  return (
    <ol className="ui-streak" aria-label={props.label}>
      {props.days.map(({ day, active }, i) => {
        const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
        const name = dayName({ year, month, date }, { weekday: "long" });
        const today = i === props.days.length - 1;
        return (
          <li key={day} className={today ? "is-today" : undefined}>
            <i className={active ? "is-on" : undefined}>
              {active && <Icon name="check" size={16} />}
            </i>
            <span aria-hidden="true">{name.slice(0, 2)}</span>
            <span className="unseen">
              {today ? "Today" : name}: {active ? "learned" : today ? "nothing yet" : "a rest"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
