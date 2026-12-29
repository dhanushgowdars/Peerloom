import type { ReactNode } from "react";
import { DayPicker } from "react-day-picker";
import { addDays, clock, type Day, dayKey, dayName, monday, read, sameDay } from "../lib/time";
import { usePhone } from "./media";
import { Badge } from "./tag";
import "./calendar.css";

const ofDate = (date: Date): Day => ({
  year: date.getFullYear(),
  month: date.getMonth() + 1,
  date: date.getDate(),
});
const toDate = (day: Day) => new Date(day.year, day.month - 1, day.date);

/**
 * Choose a day. Marked days are butter. `markSays` tells screen readers what a mark means, and
 * the page must say it too, for example "The marked days are when you are both free."
 */
export function MonthCalendar(props: {
  value: Day | null;
  onChange: (day: Day) => void;
  today: Day;
  marked?: (day: Day) => boolean;
  markSays?: string;
  /** Days before today cannot be chosen, unless this is set. */
  past?: boolean;
}) {
  const { value, today, marked, markSays = "marked", past } = props;
  // Near the end of a month, the next one shows this week and more days that can be chosen.
  const late = !past && today.date > 21;
  return (
    <DayPicker
      className="ui-month"
      mode="single"
      required
      weekStartsOn={1}
      showOutsideDays
      defaultMonth={toDate(late ? addDays(today, 14) : (value ?? today))}
      startMonth={past ? undefined : toDate(today)}
      today={toDate(today)}
      selected={value ? toDate(value) : undefined}
      onSelect={(date) => date && props.onChange(ofDate(date))}
      disabled={past ? undefined : { before: toDate(today) }}
      labels={{
        labelDayButton: (date, is) =>
          [
            dayName(ofDate(date), { day: "numeric", month: "long" }),
            dayName(ofDate(date), { weekday: "long" }),
            is.marked && markSays,
            is.today && "today",
            is.selected && "chosen",
          ]
            .filter(Boolean)
            .join(", "),
      }}
      modifiers={{
        marked: (date) =>
          (past || dayKey(ofDate(date)) >= dayKey(today)) && Boolean(marked?.(ofDate(date))),
      }}
      modifiersClassNames={{ marked: "is-marked" }}
    />
  );
}

// --- A week ---------------------------------------------------------------------------

export type Block = {
  key: string;
  day: Day;
  /** Minutes from midnight. */
  from: number;
  to: number;
  /**
   * shared: both free. mine, theirs: one of us. plan: agreed. ask: waits for an answer.
   * wait: over, and not confirmed yet. done: completed. none: it did not take place.
   */
  tone: "shared" | "mine" | "theirs" | "plan" | "ask" | "wait" | "done" | "none" | "chosen";
  /** Short words in the block. */
  text?: ReactNode;
  /** All of it, for screen readers. */
  label: string;
  href?: string;
  onPick?: () => void;
  pressed?: boolean;
};

/** Hours in which nothing happens on any day are folded, so that the rest can be read. */
function scale(opens: number, shuts: number, blocks: Block[]) {
  const all = Array.from({ length: Math.ceil((shuts - opens) / 60) }, (_, i) => opens + i * 60);
  const quiet = all.filter((h) => !blocks.some((block) => block.from < h + 60 && block.to > h));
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
    (all.reduce(
      (sum, hour) => sum + size(hour) * Math.min(Math.max((minutes - hour) / 60, 0), 1),
      0,
    ) /
      total) *
    100;
  const first = Math.min(...folded);
  return {
    part,
    total,
    hours: all.filter((hour) => !folded.has(hour)),
    fold: folded.size ? { top: `${part(first)}%`, height: `${60 / total}%` } : undefined,
  };
}

/**
 * Seven days drawn to scale, from the Monday of `start`. On a phone it is a list of the same
 * blocks, because seven columns do not fit.
 */
export function WeekGrid(props: {
  start: Day;
  zone: string;
  blocks: Block[];
  opens?: number;
  shuts?: number;
  /** Leave the dates out, for a week that repeats. */
  repeats?: boolean;
  /** Blocks hold a few lines: half an hour has room for two, and no word is cut. */
  roomy?: boolean;
}) {
  const { zone, blocks, opens = 7 * 60, shuts = 23 * 60, repeats, roomy } = props;
  const phone = usePhone();
  const now = read(new Date(), zone);
  const start = monday(props.start);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const on = (day: Day) =>
    blocks.filter((block) => sameDay(block.day, day)).sort((a, b) => a.from - b.from);
  const isToday = (day: Day) => !repeats && sameDay(day, now);
  const name = (day: Day) => dayName(day, repeats ? { weekday: "long" } : undefined);

  if (phone)
    return (
      <ol className="ui-agenda">
        {days.map((day) => (
          <li key={day.date}>
            <h3>
              {name(day)} {isToday(day) && <Badge tone="ink">Today</Badge>}
            </h3>
            {on(day).length === 0 && <p className="soft">Nothing</p>}
            {on(day).map((block) => (
              <Piece key={block.key} block={block}>
                <b>
                  {clock(block.from)} to {clock(block.to)}
                </b>{" "}
                <span>{block.text ?? block.label}</span>
              </Piece>
            ))}
          </li>
        ))}
      </ol>
    );

  const { part, hours, fold, total } = scale(
    opens,
    shuts,
    days.flatMap((day) => on(day)),
  );
  const height = roomy ? { height: `${Math.max(420, total * 84)}px` } : undefined;
  return (
    <div className="ui-week">
      <div className="ui-week-hours" aria-hidden="true" style={height}>
        {hours.map((hour) => (
          <span key={hour} style={{ top: `${part(hour)}%` }}>
            {clock(hour)}
          </span>
        ))}
      </div>
      {days.map((day) => (
        <section
          key={day.date}
          className={isToday(day) ? "is-today" : undefined}
          aria-label={name(day)}
        >
          <h3>
            {dayName(day, { weekday: "short" })} {!repeats && <b>{day.date}</b>}
          </h3>
          <div className="ui-week-day" style={height}>
            {fold && <span className="ui-week-fold" style={fold} />}
            {hours.slice(1).map((hour) => (
              <i key={hour} style={{ top: `${part(hour)}%` }} />
            ))}
            {on(day)
              .filter((block) => block.to > opens && block.from < shuts)
              .map((block) => (
                <Piece
                  key={block.key}
                  block={block}
                  style={{
                    top: `${part(block.from)}%`,
                    [roomy ? "minHeight" : "height"]: `${part(block.to) - part(block.from)}%`,
                  }}
                >
                  <span className="unseen">{block.label}</span>
                  <span aria-hidden="true">{block.text}</span>
                </Piece>
              ))}
            {isToday(day) && now.minutes > opens && now.minutes < shuts && (
              <span className="ui-week-now" style={{ top: `${part(now.minutes)}%` }}>
                <span className="unseen">Now</span>
              </span>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

type Place = { top: string; height?: string; minHeight?: string };
function Piece(props: { block: Block; style?: Place; children: ReactNode }) {
  const { block, style, children } = props;
  const className = `ui-block is-${block.tone}`;
  if (block.onPick)
    return (
      <button
        type="button"
        className={className}
        style={style}
        aria-pressed={block.pressed}
        onClick={block.onPick}
      >
        {children}
      </button>
    );
  if (block.href)
    return (
      <a href={block.href} className={className} style={style}>
        {children}
      </a>
    );
  return (
    <div className={className} style={style}>
      {children}
    </div>
  );
}
