// What the parts of Home share: who the other person is, and when two people are both free.
import type { Session, Slot, Suggestion } from "../../types";
import { addDays, moment, read, toMinutes } from "../../lib/time";

export const isOver = (session: Session) =>
  new Date(session.ends_at).getTime() <= Date.now();

/** Everyone in a session except me. In a pair of learners the host stands as `teacher`. */
export const othersIn = (session: Session, me: string) =>
  [session.teacher, ...session.learners].filter((one) => one.id !== me);

export const wayOf = (one: { kind?: string }, iTeach: boolean) =>
  one.kind === "together" ? "both" : iTeach ? "teach" : "learn";

/** The next moments of slots that repeat each week, for some days from now. */
export function upcoming(slots: Slot[], zone: string, days: number) {
  const today = read(new Date(), zone);
  return Array.from({ length: days + 1 }, (_, i) => addDays(today, i))
    .flatMap((day, i) =>
      slots
        .filter((slot) => slot.weekday === (today.weekday + i) % 7)
        .map((slot) => ({
          from: moment(day, toMinutes(slot.start), zone),
          to: moment(day, toMinutes(slot.end) || 1440, zone),
        })),
    )
    .sort((a, b) => a.from.getTime() - b.from.getTime());
}

/** When two people are next both free. The server says the days, in the zone of the answer. */
export function nextShared(one: Suggestion, zone: string) {
  const times =
    one.reasons.find((reason) => reason.code === "shared_time")?.times ?? [];
  return upcoming(times, zone, 7).find(
    (time) => time.from.getTime() > Date.now(),
  );
}

export const swapSkill = (one: Suggestion) =>
  one.reasons.find((reason) => reason.code === "can_swap")?.skills[0];

/** What the page for agreeing a time should open with. */
export const askFor = (one: Suggestion) => ({
  skill: one.taught.id,
  kind:
    one.relationship === "together"
      ? "together"
      : one.exchange
        ? "swap"
        : "learn",
});
