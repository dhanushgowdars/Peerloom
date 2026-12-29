import type { Progress } from "../../contracts";
import { Icon, Section } from "../../ui";
import { ACHIEVEMENTS, shortDay } from "./words";

/** What was reached, large. What is still open, quietly: none of it is asked for. */
export function Achievements({ data }: { data: Progress }) {
  const earned = data.achievements
    .filter((one) => one.earned_on)
    .sort((a, b) => (b.earned_on ?? "").localeCompare(a.earned_on ?? ""));
  const open = data.achievements.filter((one) => !one.earned_on);
  return (
    <Section title="Achievements">
      {earned.length > 0 && (
        <ul className="progress-earned">
          {earned.map((one) => (
            <li key={one.code}>
              <i>
                <Icon name={ACHIEVEMENTS[one.code].icon} size={34} />
              </i>
              <b>{ACHIEVEMENTS[one.code].name}</b>
              <span>{one.earned_on && shortDay(one.earned_on)}</span>
            </li>
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <>
          <h3 className="progress-open-title">
            {earned.length
              ? "Still open, in your own time"
              : "All of these are open, in your own time"}
          </h3>
          <ul className="progress-open">
            {open.map((one) => (
              <li key={one.code}>
                <Icon name={ACHIEVEMENTS[one.code].icon} />
                <span>
                  <b>{ACHIEVEMENTS[one.code].name}</b>
                  <small>{ACHIEVEMENTS[one.code].how}</small>
                </span>
                {one.needed > 1 && one.done > 0 && (
                  <span className="progress-far">
                    {one.done} of {one.needed}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
