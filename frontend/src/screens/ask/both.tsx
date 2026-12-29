import { cityOf, clock, dayName, dayWord, read, sameClock, sameDay, span } from "../../lib/time";
import "./both.css";

/**
 * The time of a session, large. When the clocks of the two people differ, both are shown, each
 * with its place, and with the date where that differs too.
 */
export function BothTimes(props: {
  from: string | Date;
  to: string | Date;
  zone: string;
  other?: { name: string; zone?: string };
}) {
  const { zone, other } = props;
  const from = new Date(props.from).toISOString();
  const to = new Date(props.to).toISOString();
  const differs = other?.zone && !sameClock(zone, other.zone, from);
  return (
    <div className="both">
      <p className="both-mine">
        <time dateTime={from}>
          <span>{dayWord(from, zone)}</span> <b>{span(from, to, zone)}</b>
        </time>
      </p>
      {differs && other.zone && (
        <>
          <p className="both-note">Your time, {cityOf(zone)}</p>
          <p className="both-theirs">
            <span>
              For {other.name}, {cityOf(other.zone)}
            </span>{" "}
            <b>
              {!sameDay(read(from, zone), read(from, other.zone)) &&
                `${dayName(read(from, other.zone), { weekday: "long", day: "numeric", month: "short" })}, `}
              {span(from, to, other.zone)}
            </b>
          </p>
        </>
      )}
      {other && !other.zone && (
        <p className="both-note">
          In your time, {cityOf(zone)}. {other.name} does not show their time zone.
        </p>
      )}
    </div>
  );
}

/** The same as `When`, for the middle of a sentence: "tomorrow, 18:00". */
export function Moment({ at, zone }: { at: string; zone: string }) {
  const day = dayWord(at, zone).replace(/^To(day|morrow)$/, "to$1");
  return (
    <time dateTime={at}>
      {day}, {clock(read(at, zone).minutes)}
    </time>
  );
}
