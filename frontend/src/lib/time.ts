// Times are shown in the time zone of the person's profile, and every page says which one.
export type Day = { year: number; month: number; date: number };
export type Moment = Day & { minutes: number; weekday: number };

const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string) {
  let found = formats.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    formats.set(zone, found);
  }
  return found;
}

/** Monday is 0, as in the API. */
export const weekdayOf = (day: Day) =>
  (new Date(Date.UTC(day.year, day.month - 1, day.date)).getUTCDay() + 6) % 7;

export function read(at: string | Date, zone: string): Moment {
  const part = Object.fromEntries(
    format(zone)
      .formatToParts(new Date(at))
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const day = { year: part.year!, month: part.month!, date: part.day! };
  return { ...day, minutes: part.hour! * 60 + part.minute!, weekday: weekdayOf(day) };
}

export function addDays(day: Day, days: number): Day {
  const moved = new Date(Date.UTC(day.year, day.month - 1, day.date + days));
  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    date: moved.getUTCDate(),
  };
}

export const dayKey = (day: Day) => day.year * 10_000 + day.month * 100 + day.date;
export const sameDay = (one: Day, other: Day) => dayKey(one) === dayKey(other);

/** The moment when the clocks of a zone show this day and time. */
export function moment(day: Day, minutes: number, zone: string): Date {
  const wanted = Date.UTC(day.year, day.month - 1, day.date, 0, minutes);
  let at = wanted;
  for (let i = 0; i < 2; i++) {
    const shown = read(new Date(at), zone);
    at += wanted - Date.UTC(shown.year, shown.month - 1, shown.date, 0, shown.minutes);
  }
  return new Date(at);
}

export const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const toMinutes = (text: string) => {
  const [hour = 0, minute = 0] = text.split(":").map(Number);
  return hour * 60 + minute;
};

type Style = Intl.DateTimeFormatOptions;
export const dayName = (
  day: Day,
  style: Style = { weekday: "long", day: "numeric", month: "long" },
) =>
  new Date(Date.UTC(day.year, day.month - 1, day.date)).toLocaleDateString("en-GB", {
    ...style,
    timeZone: "UTC",
  });

/** The zone of this browser. Pages show times in the zone of the profile, not in this one. */
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const ZONE_NAMES: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata" };
/** The current name of a zone. Browsers still use some older ones. */
export const zoneName = (zone: string) => (ZONE_NAMES[zone] ?? zone).replaceAll("_", " ");
/** "Kolkata" for "Asia/Kolkata" */
export const cityOf = (zone: string) => zoneName(zone).split("/").at(-1)!;

/** "18:00 to 19:00" */
export const span = (from: string, to: string, zone: string) =>
  `${clock(read(from, zone).minutes)} to ${clock(read(to, zone).minutes)}`;

/** "Today", "Tomorrow" or "Friday 1 January" */
export function dayWord(at: string | Date, zone: string, style?: Style, now = new Date()): string {
  const day = read(at, zone);
  const today = read(now, zone);
  if (sameDay(day, today)) return "Today";
  if (sameDay(day, addDays(today, 1))) return "Tomorrow";
  return dayName(day, style);
}

export const monday = (day: Day) => addDays(day, -weekdayOf(day));

/** Whether two zones show the same clock at this moment. */
export const sameClock = (one: string, other: string, at: string | Date) => {
  const [a, b] = [read(at, one), read(at, other)];
  return sameDay(a, b) && a.minutes === b.minutes;
};
