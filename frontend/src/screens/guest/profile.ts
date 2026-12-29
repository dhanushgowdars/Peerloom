// What a guest's profile says, in short words.
import type { GuestProfile } from "../../contracts";
import { DAYS, LEVELS, listOf } from "../../lib/names";

export const learned = (profile: GuestProfile) =>
  profile.skills.filter((one) => one.direction === "learn");
export const taught = (profile: GuestProfile) =>
  profile.skills.filter((one) => one.direction === "teach");
const names = (skills: GuestProfile["skills"]) => listOf(skills.map((one) => one.skill.name));

/** What this person would say about themselves. */
export function says(profile: GuestProfile): string {
  const [learns, teaches] = [names(learned(profile)), names(taught(profile))];
  if (learns) return `I want to learn ${learns}`;
  if (teaches) return `I can teach ${teaches}`;
  return "I am looking around";
}

const partOf = (start: string) =>
  start < "12:00" ? "morning" : start < "17:00" ? "afternoon" : "evening";

/** "Monday, Tuesday and Thursday evenings", or each day with its part. */
export function freeTime({ week }: GuestProfile): string {
  if (!week.length) return "No free time yet";
  const parts = new Set(week.map((slot) => partOf(slot.start)));
  const [only] = parts;
  const days = (all: typeof week) =>
    listOf([...new Set(all.map((slot) => DAYS[slot.weekday] ?? ""))]);
  if (parts.size === 1) return `${days(week)} ${only}${week.length > 1 ? "s" : ""}`;
  return listOf([
    ...new Set(week.map((slot) => `${DAYS[slot.weekday]} ${partOf(slot.start)}`)),
  ]);
}

export const levelWords = (skill: GuestProfile["skills"][number]) =>
  skill.target_level === null
    ? `${LEVELS[skill.level]} level`
    : `from “${LEVELS[skill.level]}” to “${LEVELS[skill.target_level]}”`;
