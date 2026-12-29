// When two people are both free, on real dates.
//
// The server says a shared time as it is this week, in my time zone: "Thursday 19:00 to 20:30". When
// the clocks change in only one of our countries, that time moves for one of us. So each date is
// worked out from what stays the same: their clock for their free time, and mine for my own.
import { addDays, type Day, moment, monday, read, toMinutes } from "../../lib/time";
import type { Reason, Week } from "../../types";

export type Interval = { from: Date; to: Date };
const MINUTE = 60_000;
/** The server takes requests for the next 90 days. */
const WEEKS = 14;
const DAYS_AHEAD = 90;

const lengthOf = (one: Interval) => (one.to.getTime() - one.from.getTime()) / MINUTE;
export const after = (at: Date, minutes: number) => new Date(at.getTime() + minutes * MINUTE);
export const overlaps = (one: Interval, other: Interval) =>
  one.from < other.to && other.from < one.to;

function merged(all: Interval[]): Interval[] {
  const found: Interval[] = [];
  for (const one of [...all].sort((a, b) => +a.from - +b.from)) {
    const last = found.at(-1);
    if (last && one.from <= last.to) last.to = new Date(Math.max(+last.to, +one.to));
    else found.push({ ...one });
  }
  return found;
}

function common(some: Interval[], others: Interval[]): Interval[] {
  return some.flatMap((one) =>
    others
      .filter((other) => overlaps(one, other))
      .map((other) => ({
        from: new Date(Math.max(+one.from, +other.from)),
        to: new Date(Math.min(+one.to, +other.to)),
      })),
  );
}

/** What is not over yet, and can still be asked for. */
const ahead = (all: Interval[], now: Date) =>
  merged(all).filter(
    (one) => +one.to - +now > 15 * MINUTE && +one.from < +after(now, DAYS_AHEAD * 24 * 60) && lengthOf(one) >= 15,
  );

/** One time of the week, on every date to come, by the clock of one zone. */
const everyWeek = (day: Day, minutes: number, length: number, zone: string): Interval[] =>
  Array.from({ length: WEEKS }, (_, week) => {
    const from = moment(addDays(day, 7 * week), minutes, zone);
    return { from, to: after(from, length) };
  });

/** My own free time. Only I see it. */
export function myFreeTimes(week: Week | undefined, now = new Date()): Interval[] {
  if (!week) return [];
  const first = monday(read(now, week.time_zone));
  return ahead(
    week.slots.flatMap((slot) =>
      Array.from({ length: WEEKS }, (_, i) => {
        const day = addDays(first, slot.weekday + 7 * i);
        return {
          from: moment(day, toMinutes(slot.start), week.time_zone),
          to: moment(day, toMinutes(slot.end), week.time_zone),
        };
      }),
    ),
    now,
  );
}

/** When both are free. Never more than is known: a doubtful quarter of an hour is left out. */
export function sharedTimes(
  times: Reason["times"],
  zone: string,
  theirZone: string | undefined,
  mine: Interval[],
  now = new Date(),
): Interval[] {
  const first = monday(read(now, zone));
  const found = times.flatMap((time) => {
    const day = addDays(first, time.weekday);
    const start = toMinutes(time.start);
    const byMyClock = everyWeek(day, start, time.minutes, zone);
    if (!theirZone || !byMyClock[0]) return byMyClock;
    const there = read(byMyClock[0].from, theirZone);
    const byTheirClock = everyWeek(there, there.minutes, time.minutes, theirZone);
    return common(byTheirClock, mine.length ? mine : byMyClock);
  });
  return ahead(found, now);
}

/** Every half hour at which something of this length can begin, and that I have not given away. */
export function startsIn(
  shared: Interval[],
  minutes: number,
  busy: Interval[] = [],
  now = new Date(),
): Date[] {
  return shared.flatMap((one) => {
    const starts: Date[] = [];
    for (let at = one.from; after(at, minutes) <= one.to; at = after(at, 30))
      if (at > now && !busy.some((other) => overlaps(other, { from: at, to: after(at, minutes) })))
        starts.push(at);
    return starts;
  });
}

/** An interval as pieces of single days, for drawing it. */
export function byDay({ from, to }: Interval, zone: string): { day: Day; from: number; to: number }[] {
  const start = read(from, zone);
  let left = (+to - +from) / MINUTE;
  const pieces: { day: Day; from: number; to: number }[] = [];
  for (let day: Day = start, at = start.minutes; left > 0; day = addDays(day, 1), at = 0) {
    const length = Math.min(left, 1440 - at);
    pieces.push({ day, from: at, to: at + length });
    left -= length;
  }
  return pieces;
}
