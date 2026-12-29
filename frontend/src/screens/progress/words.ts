// What each kind of activity and each achievement is called. The numbers are the rules of the
// server (backend/app/activity/rules.py); the server alone counts.
import type { AchievementCode, ActivityKind } from "../../contracts";
import { type Day, dayName } from "../../lib/time";
import type { IconName } from "../../ui";

type Kind = {
  /** In a list of what gave XP. */
  did: string;
  /** In a sentence about one day. */
  short: string;
  icon: IconName;
  xp: number;
  rule: string;
  limit: string;
};
export const KINDS: Record<ActivityKind, Kind> = {
  learned: {
    did: "Learned in a session",
    short: "learned in a session",
    icon: "learn",
    xp: 20,
    rule: "A session as the learner",
    limit: "Two a day",
  },
  taught: {
    did: "Taught in a session",
    short: "taught in a session",
    icon: "teach",
    xp: 30,
    rule: "A session as the teacher",
    limit: "Two a day",
  },
  together: {
    did: "Learned together",
    short: "learned together",
    icon: "together",
    xp: 20,
    rule: "A session of learning together",
    limit: "Two a day",
  },
  swap: {
    did: "Finished a swap",
    short: "finished a swap",
    icon: "swap",
    xp: 20,
    rule: "Both halves of a swap",
    limit: "Once for each swap",
  },
  goal: {
    did: "Reached a goal",
    short: "reached a goal",
    icon: "goal",
    xp: 15,
    rule: "A goal that you reached, a week or more after you wrote it",
    limit: "One a week",
  },
  log: {
    did: "Wrote what you learned",
    short: "wrote what you learned",
    icon: "edit",
    xp: 5,
    rule: "Writing down 15 minutes or more",
    limit: "Once a day",
  },
  resource: {
    did: "Finished a lesson",
    short: "finished a lesson",
    icon: "resources",
    xp: 5,
    rule: "A lesson that you marked as finished",
    limit: "Two a day",
  },
  profile: {
    did: "Filled in your profile",
    short: "filled in your profile",
    icon: "person",
    xp: 20,
    rule: "A profile with a skill, a language and free time",
    limit: "Once",
  },
};

/** The server gives fewer points when a limit was reached. It does not say which one. */
export function limitOf(kind: ActivityKind, points: number, dayXp: number, daily: number) {
  const full = KINDS[kind].xp;
  if (points >= full) return undefined;
  if (dayXp >= daily) return `The day was full at ${daily} XP`;
  if (kind === "learned" || kind === "taught" || kind === "together")
    return "No XP: more than two such sessions that day, or a third one with the same person in seven days";
  if (kind === "resource") return "No XP: two lessons a day count";
  if (kind === "goal") return "No XP: one goal a week counts";
  return "No XP, because a limit was reached";
}

/** The eight XP ranks. They name time and effort, so that nobody reads them as a level of skill. */
export const RANK_NAMES = [
  "First steps",
  "Warming up",
  "Finding a rhythm",
  "On the way",
  "Steady",
  "Going strong",
  "Long run",
  "Full stride",
];

export const ACHIEVEMENTS: Record<
  AchievementCode,
  { name: string; how: string; unit: string; icon: IconName }
> = {
  first_session: {
    name: "First session",
    how: "Confirm one session",
    unit: "sessions",
    icon: "star",
  },
  first_taught: {
    name: "First taught",
    how: "Teach someone once",
    unit: "sessions taught",
    icon: "teach",
  },
  exchange: {
    name: "Skill exchange",
    how: "Finish both halves of a swap",
    unit: "swaps",
    icon: "swap",
  },
  together: {
    name: "Learning together",
    how: "Have a session where nobody teaches",
    unit: "sessions",
    icon: "together",
  },
  streak_7: {
    name: "Seven days",
    how: "Learn on seven days in a row",
    unit: "days",
    icon: "flame",
  },
  steady_4_weeks: {
    name: "Four steady weeks",
    how: "Have a session in four weeks in a row",
    unit: "weeks",
    icon: "calendar",
  },
  partners_3: {
    name: "Three partners",
    how: "Have sessions with three people",
    unit: "people",
    icon: "people",
  },
  contributor: {
    name: "Knowledge contributor",
    how: "Teach five sessions",
    unit: "sessions taught",
    icon: "trophy",
  },
};

export function toDay(text: string): Day {
  const [year = 0, month = 1, date = 1] = text.split("-").map(Number);
  return { year, month, date };
}
export const toText = ({ year, month, date }: Day) =>
  `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
export const shortDay = (text: string) => dayName(toDay(text), { day: "numeric", month: "long" });
