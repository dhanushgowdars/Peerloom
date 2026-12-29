// A week drawn to scale. Home uses it to show what is planned, and scheduling to choose a time.
import type { ReactNode } from "react";
import { addDays, clock, type Day, dayName, read, sameDay, weekdayOf } from "../time";

export type Block = {
  key: string;
  day: Day;
  from: number;
  to: number;
  className: string;
  content?: ReactNode;
  onPick?: () => void;
  label?: string;
  pressed?: boolean;
};

export const monday = (day: Day) => addDays(day, -weekdayOf(day));

export function Week(props: {
  start: Day;
  zone: string;
  opens: number;
  shuts: number;
  blocks: Block[];
}) {
  const { start, opens, shuts, blocks } = props;
  const now = read(new Date(), props.zone);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  // Hours in which nothing happens on any day are folded, so that the rest can be read.
  const all = Array.from({ length: Math.floor((shuts - opens) / 60) }, (_, i) => opens + i * 60);
  const used = (hour: number) =>
    blocks.some(
      (block) =>
        block.from < hour + 60 && block.to > hour && days.some((day) => sameDay(day, block.day)),
    );
  const quiet = all.filter((hour) => !used(hour));
  const folded = new Set(
    quiet.filter((hour) => {
      let from = hour;
      let to = hour;
      while (quiet.includes(from - 60)) from -= 60;
      while (quiet.includes(to + 60)) to += 60;
      return to - from >= 120 && from > opens && to + 60 < shuts;
    }),
  );
  const size = (hour: number) => (folded.has(hour) ? 0.6 / folded.size : 1);
  const total = all.reduce((sum, hour) => sum + size(hour), 0);
  const part = (minutes: number) =>
    all.reduce(
      (sum, hour) => sum + size(hour) * Math.min(Math.max((minutes - hour) / 60, 0), 1),
      0,
    ) / total;
  const top = (minutes: number) => `${part(minutes) * 100}%`;
  const hours = [...all, shuts].filter((hour) => !folded.has(hour) || !folded.has(hour - 60));
  const fold = folded.size > 0 && {
    top: top(Math.min(...folded)),
    height: `${(0.6 / total) * 100}%`,
  };
  return (
    <div className="week">
      <div className="week-hours" aria-hidden="true">
        {hours.map((hour) => (
          <span key={hour} style={{ top: top(hour) }}>
            {clock(hour)}
          </span>
        ))}
      </div>
      {days.map((day) => (
        <section
          key={day.date}
          className={sameDay(day, now) ? "day is-today" : "day"}
          aria-label={dayName(day)}
        >
          <h2>
            {dayName(day, { weekday: "short" })} <b>{day.date}</b>
          </h2>
          <div className="day-space">
            {fold && <span className="fold" style={fold} />}
            {hours.slice(1, -1).map((hour) => (
              <i key={hour} style={{ top: top(hour) }} />
            ))}
            {blocks
              .filter((block) => sameDay(block.day, day) && block.to > opens && block.from < shuts)
              .map((block) => {
                const place = {
                  top: top(Math.max(block.from, opens)),
                  height: `${(part(Math.min(block.to, shuts)) - part(Math.max(block.from, opens))) * 100}%`,
                };
                return block.onPick ? (
                  <button
                    key={block.key}
                    type="button"
                    className={`block ${block.className}`}
                    style={place}
                    aria-label={block.label}
                    aria-pressed={block.pressed}
                    onClick={block.onPick}
                  >
                    {block.content}
                  </button>
                ) : (
                  <div key={block.key} className={`block ${block.className}`} style={place}>
                    {block.content}
                  </div>
                );
              })}
            {sameDay(day, now) && now.minutes > opens && now.minutes < shuts && (
              <span className="now" style={{ top: top(now.minutes) }}>
                <span className="unseen">Now</span>
              </span>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
