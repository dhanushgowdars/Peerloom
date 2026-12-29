import type { Progress } from "../../contracts";
import { Icon, Section } from "../../ui";
import { Bar } from "./bar";
import { ACHIEVEMENTS, shortDay } from "./words";

/** What was reached is filled and has a tick. What is open has an outline, and nobody asks for it. */
export function Achievements({ data }: { data: Progress }) {
  const earned = data.achievements
    .filter((one) => one.earned_on)
    .sort((a, b) => (b.earned_on ?? "").localeCompare(a.earned_on ?? ""));
  const open = data.achievements.filter((one) => !one.earned_on);
  return (
    <Section
      title="Achievements"
      aside={
        <p className="soft">
          {earned.length} of {data.achievements.length} reached
        </p>
      }
    >
      {earned.length > 0 && (
        <ul className="progress-earned">
          {earned.map((one) => (
            <li key={one.code}>
              <i className="progress-medal is-reached">
                <Icon name={ACHIEVEMENTS[one.code].icon} size={30} />
                <span>
                  <Icon name="check" size={14} />
                </span>
              </i>
              <span>
                <b>{ACHIEVEMENTS[one.code].name}</b>
                <small>Reached {one.earned_on && shortDay(one.earned_on)}</small>
              </span>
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
                <i className="progress-medal">
                  <Icon name={ACHIEVEMENTS[one.code].icon} size={24} />
                </i>
                <span>
                  <b>{ACHIEVEMENTS[one.code].name}</b>
                  <small>{ACHIEVEMENTS[one.code].how}</small>
                </span>
                {one.needed > 1 && (
                  <span className="progress-far">
                    {one.done} of {one.needed}
                    <Bar part={one.done / one.needed} />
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
