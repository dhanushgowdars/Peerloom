// The next seven days, from today. Not drawn to scale: what counts is the day and the time.
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import { firstName, listOf } from "../../lib/names";
import {
  addDays,
  clock,
  dayKey,
  dayName,
  dayWord,
  read,
  sameDay,
  span,
} from "../../lib/time";
import type { Request, Session, Week } from "../../types";
import { Icon } from "../../ui";
import { othersIn, upcoming, wayOf } from "./facts";

type Entry = {
  key: string;
  from: string;
  to: string;
  skill: string;
  who: string;
  way: "learn" | "teach" | "both";
  asked: boolean;
  href: string;
};
const VERBS = { learn: "Learn", teach: "Teach", both: "Learn together" };

export function usePlanned(sessions: Session[], requests: Request[]): Entry[] {
  const space = useSpace();
  const links = useLinks();
  const me = space.my_membership_id;
  return [
    ...sessions
      .filter((one) => one.status === "confirmed")
      .map((one) => ({
        key: one.id,
        from: one.starts_at,
        to: one.ends_at,
        skill: one.skill.name,
        who: listOf(
          othersIn(one, me).map((person) => firstName(person.display_name)),
        ),
        way: wayOf(one, one.i_teach) as Entry["way"],
        asked: false,
        href: links.session(one.id),
      })),
    ...requests
      .filter((one) => one.status === "pending")
      .map((one) => ({
        key: one.id,
        from: one.starts_at,
        to: one.ends_at,
        skill: one.skill.name,
        who: firstName(
          (one.sender.id === me ? one.recipient : one.sender).display_name,
        ),
        way: wayOf(one, one.teacher_id === me) as Entry["way"],
        asked: true,
        href: links.sessions({ show: "requests" }),
      })),
  ].sort((a, b) => a.from.localeCompare(b.from));
}

export function WeekAhead({
  planned,
  week,
}: {
  planned: Entry[];
  week?: Week;
}) {
  const { user } = useMe();
  const zone = user.time_zone;
  const today = read(new Date(), zone);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const free = week ? upcoming(week.slots, week.time_zone, 7) : [];
  return (
    <ol className="home-week">
      {days.map((day, i) => {
        const mine = planned.filter((one) =>
          sameDay(read(one.from, zone), day),
        );
        const open = free.filter(
          (one) =>
            sameDay(read(one.from, zone), day) && one.to.getTime() > Date.now(),
        );
        const is = [
          i === 0 && "is-today",
          !mine.length && !open.length && "is-quiet",
        ];
        return (
          <li
            key={dayKey(day)}
            className={is.filter(Boolean).join(" ") || undefined}
          >
            <h3>
              <span className="unseen">{dayName(day)}</span>
              <span aria-hidden="true">
                {i === 0 ? "Today" : dayName(day, { weekday: "short" })}{" "}
                <b>{day.date}</b>
              </span>
            </h3>
            <div>
              {mine.map((one) => (
                <a
                  key={one.key}
                  href={one.href}
                  className={`home-block is-${one.way}${one.asked ? " is-asked" : ""}`}
                >
                  <b>{one.skill}</b>
                  <span>
                    <span className="unseen">{VERBS[one.way]}, </span>
                    {clock(read(one.from, zone).minutes)}
                    {one.who && `, ${one.who}`}
                  </span>
                  {one.asked && <span>Not agreed yet</span>}
                </a>
              ))}
              {open.map((one) => (
                <p key={one.from.getTime()} className="home-free">
                  <Icon name="clock" size={16} />
                  <span>
                    <span className="unseen">You are free </span>
                    {span(one.from.toISOString(), one.to.toISOString(), zone)}
                  </span>
                </p>
              ))}
              {!mine.length && !open.length && (
                <p className="home-free is-none">Nothing</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** What comes after the next session, when it is not in these seven days. */
export function Later({ planned }: { planned: Entry[] }) {
  const { user } = useMe();
  if (!planned.length) return null;
  return (
    <ul className="home-later" aria-label="After these seven days">
      {planned.slice(0, 3).map((one) => (
        <li key={one.key}>
          <a href={one.href}>
            <b>
              {one.skill} with {one.who}
            </b>
            <span>
              {dayWord(one.from, user.time_zone)},{" "}
              {span(one.from, one.to, user.time_zone)}
              {one.asked && ". Not agreed yet"}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
