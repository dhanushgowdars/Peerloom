// Why someone is shown, in words. The server sends facts, and never a score.
//
// Wording rules (docs/COMPLETE_SCOPE.md, sections 8 and 9):
// - Two people who learn together are never "mentor", "teaches" or "helps".
// - A level is by someone's own account.
// - A language is only named when both entered it. "Not listed" is not a lack.
// - A limit is said openly, and nobody is hidden without a sentence about it.
import type { ReactNode } from "react";
import type { Relationship } from "../contracts";
import { useLists } from "../lib/data";
import { count, DAYS, firstName, languageName, LEVELS, listOf, nameIn } from "../lib/names";
import { zoneName } from "../lib/time";
import type { Reason, SkillRef, Suggestion } from "../types";
import { Icon, type IconName } from "./icon";
import "./reason.css";

export type ReasonCode = Reason["code"];

export const REASON_ICONS: Record<ReasonCode, IconName> = {
  teaches_skill: "teach",
  related_skill: "links",
  level_above: "level",
  serves_goal: "goal",
  shared_time: "clock",
  can_swap: "swap",
  no_shared_time: "clock",
  both_learning: "together",
  same_level: "level",
  near_level: "level",
  same_target: "goal",
  shared_language: "languages",
  partly_shared_language: "languages",
  no_shared_language: "languages",
  language_not_listed: "languages",
  shared_interest: "star",
  same_department: "school",
  same_institution: "school",
};

/** Limits, drawn quietly. They are not faults of a person. */
const LIMITS = new Set<ReasonCode>([
  "no_shared_time",
  "no_shared_language",
  "language_not_listed",
  "partly_shared_language",
]);

const skills = (all: SkillRef[]) => listOf(all.map((one) => one.name));

/** "Tuesday 18:30 to 21:00 and Thursday 18:00 to 20:00" */
export const sharedTimes = (times: Reason["times"]) =>
  listOf(times.map((t) => `${DAYS[t.weekday]} ${t.start} to ${t.end}`));

type About = {
  /** The name of the other person. */
  name: string;
  /** The zone of `times`, when it needs to be said. */
  zone?: string;
  /** Someone from outside the community: only the usual parts of a day are known. */
  rough?: boolean;
};

/** One reason as a sentence, and sometimes a second line. */
export function reasonWords(
  reason: Reason,
  about: About & { interest?: (code: string) => string },
): [ReactNode, ReactNode?] {
  const name = firstName(about.name);
  const languages = listOf((reason.languages ?? []).map(languageName));
  const level = LEVELS[reason.levels ?? 0];
  switch (reason.code) {
    case "teaches_skill":
      return [
        <>
          Teaches <b>{skills(reason.skills)}</b>
        </>,
      ];
    case "related_skill":
      return [
        <>
          Teaches <b>{reason.skills[0]?.name}</b>, which is related to {reason.skills[1]?.name}
        </>,
      ];
    case "level_above":
      return [`${count(reason.levels ?? 0, "level")} above you`, "By their own account"];
    case "serves_goal":
      return ["Fits your goal", reason.goals.join("; ")];
    case "shared_time":
      if (about.rough)
        return ["You are often free at the same time", "Only rough times are known"];
      return [
        "You are both free",
        `${sharedTimes(reason.times)}${about.zone ? `, ${zoneName(about.zone)} time` : ""}`,
      ];
    case "can_swap":
      return [
        <>
          Wants to learn <b>{skills(reason.skills)}</b> from you
        </>,
        "You could swap an hour for an hour",
      ];
    case "no_shared_time":
      return ["No shared free time is known", `You can still suggest a time to ${name}`];
    case "both_learning":
      return [
        <>
          You both want to learn <b>{skills(reason.skills)}</b>
        </>,
      ];
    case "same_level":
      return reason.levels === 0
        ? ["You are both new to it", "Nobody has to know more than the other"]
        : ["You are at the same level", `${level}, by your own accounts`];
    case "near_level":
      return ["You are one level apart", `${name} says: ${level}`];
    case "same_target":
      return ["You are aiming for the same level"];
    case "shared_language":
      return [`You both speak ${languages}`];
    case "partly_shared_language":
      return [`You could both manage in ${languages}`, "For one of you it is conversational"];
    case "no_shared_language":
      return ["No language in common", "Going by the languages that you both listed"];
    case "language_not_listed":
      return ["Language not listed", `Ask ${name} which one suits you both`];
    case "shared_interest":
      return [
        `You are both interested in ${listOf(
          (reason.interests ?? []).map((one) => about.interest?.(one) ?? one),
        )}`,
      ];
    case "same_department":
      return ["You study in the same department"];
    case "same_institution":
      return ["You are at the same institution", "By your own accounts, not checked"];
  }
}

export function ReasonLine({ reason, ...about }: { reason: Reason } & About) {
  const lists = useLists();
  const [first, second] = reasonWords(reason, {
    ...about,
    interest: (code) => nameIn(lists.data?.interests, code),
  });
  return (
    <li className={LIMITS.has(reason.code) ? "is-limit" : undefined}>
      <Icon name={REASON_ICONS[reason.code]} />
      <span>
        {first} {second && <small>{second}</small>}
      </span>
    </li>
  );
}

/** Reasons first, then limits. `max` shows the first ones, in the order of the server. */
export function Reasons(
  props: About & { reasons: Reason[]; warnings?: Reason[]; max?: number; wide?: boolean },
) {
  const { reasons, warnings = [], max, wide, ...about } = props;
  // A limit can be in both lists.
  const codes = new Set(reasons.map((one) => one.code));
  const all = [...reasons, ...warnings.filter((one) => !codes.has(one.code))];
  return (
    <ul className={wide ? "ui-reasons is-wide" : "ui-reasons"}>
      {all.slice(0, max).map((reason) => (
        <ReasonLine key={reason.code} reason={reason} {...about} />
      ))}
    </ul>
  );
}

/** What two people are to each other, as a heading. */
export function fitTitle(
  one: Pick<Suggestion, "person" | "taught" | "wanted" | "relationship" | "reasons">,
): string {
  const { person, taught, wanted, reasons } = one;
  if (one.relationship !== "together") return `${person.display_name} can teach you ${taught.name}`;
  const start = reasons.some((reason) => reason.code === "same_level" && reason.levels === 0);
  return `You and ${firstName(person.display_name)} ${
    start ? "are both new to" : "both want to learn"
  } ${wanted.name}`;
}

/** The name of each kind of partner, for filters and tags. */
export const RELATIONSHIPS: Record<Relationship, { name: string; says: string; icon: IconName }> = {
  mentor: { name: "Someone who can teach me", says: "They know more than you do", icon: "teach" },
  together: {
    name: "Someone who is learning too",
    says: "At a similar level, side by side",
    icon: "together",
  },
  exchange: { name: "Skill exchange", says: "Each of you teaches the other", icon: "swap" },
};
