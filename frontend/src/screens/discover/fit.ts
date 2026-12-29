// One way to describe everyone who fits, from the community and from beyond it.
import type { ContactKind, FoundPerson } from "../../contracts";
import { DAYS, firstName, languageName, LEVELS, listOf } from "../../lib/names";
import type { Reason, Ref, SkillRef, Suggestion } from "../../types";
import { sharedTimes, type IconName } from "../../ui";


/** A skill of mine, as my profile or my discovery holds it. */
export type Held = { skill: SkillRef; level: number };
/** can_help: I could teach them. */
export type FitKind = "mentor" | "together" | "can_help";
export type Fit = {
  /** The person, with a number when they are here for a second reason. */
  key: string;
  person: Ref;
  kind: FitKind;
  exchange: boolean;
  wanted: SkillRef;
  taught: SkillRef;
  related: boolean;
  reasons: Reason[];
  warnings: Reason[];
  /** From beyond the community: only the usual parts of a day are known. */
  rough: boolean;
  country: string | null;
  /** Minutes that their clock is ahead of mine. */
  ahead: number | null;
};

function withKeys(fits: Omit<Fit, "key">[]): Fit[] {
  const seen = new Map<string, number>();
  return fits.map((fit) => {
    const times = (seen.get(fit.person.id) ?? 0) + 1;
    seen.set(fit.person.id, times);
    return { ...fit, key: times > 1 ? `${fit.person.id}~${times}` : fit.person.id };
  });
}

export const fromSuggestions = (items: Suggestion[]): Fit[] =>
  withKeys(
    items.map((item) => ({
      ...item,
      kind: item.relationship ?? "mentor",
      exchange: item.exchange ?? false,
      rough: false,
      country: null,
      ahead: null,
    })),
  );

export const fromFound = (items: FoundPerson[]): Fit[] =>
  withKeys(
    items.map((item) => ({
      person: item.person,
      kind: item.relationship,
      exchange: item.exchange,
      wanted: item.wanted,
      taught: item.wanted,
      related: false,
      reasons: item.reasons as Reason[],
      warnings: item.warnings as Reason[],
      rough: true,
      country: item.country_code,
      ahead: item.local_time_difference,
    })),
  );

/** A limit can be in both lists. */
export const factOf = (fit: Fit, code: Reason["code"]) =>
  [...fit.reasons, ...fit.warnings].find((one) => one.code === code);

/** What they would learn from me. */
export const givesOf = (fit: Fit): SkillRef[] => factOf(fit, "can_swap")?.skills ?? [];
export const namesIn = (skills: SkillRef[]) => listOf(skills.map((one) => one.name));

/** Why this person, as a heading. */
export function headline(fit: Fit): string {
  const name = firstName(fit.person.display_name);
  if (fit.kind === "together")
    return factOf(fit, "same_level")?.levels === 0
      ? `You and ${name} are both new to ${fit.wanted.name}`
      : `You and ${name} both want to learn ${fit.wanted.name}`;
  if (fit.kind === "can_help") return `You can teach ${name} ${fit.wanted.name}`;
  if (fit.exchange && givesOf(fit).length)
    return `You and ${name} could swap ${givesOf(fit)[0]!.name} for ${fit.taught.name}`;
  if (fit.related) return `${name} teaches ${fit.taught.name}, close to ${fit.wanted.name}`;
  return `${name} can teach you ${fit.taught.name}`;
}

const PARTS: [number, string][] = [
  [22, "night"],
  [17, "evening"],
  [12, "afternoon"],
  [0, "morning"],
];
const partOf = (time: string) => PARTS.find(([from]) => Number(time.slice(0, 2)) >= from)![1];

/** The time that both have, as far as it is known. */
export function timeWords(fit: Fit, most = 9): string | null {
  const times = factOf(fit, "shared_time")?.times.slice(0, most);
  if (!times?.length) return null;
  if (!fit.rough) return `You are both free ${sharedTimes(times)}`;
  return `You are both often free on ${listOf(
    times.map((one) => `${DAYS[one.weekday]} ${partOf(one.start)}`),
  )}`;
}

/** What is known about a language. `good` only when it is comfortable for both. */
export function languageOf(fit: Fit): { good: boolean; short: string; long: string } | null {
  const all = (reason?: Reason) => listOf((reason?.languages ?? []).map(languageName));
  const shared = factOf(fit, "shared_language");
  if (shared) return { good: true, short: all(shared), long: `You both speak ${all(shared)}` };
  const partly = factOf(fit, "partly_shared_language");
  if (partly)
    return {
      good: false,
      short: `${all(partly)}, partly`,
      long: `You could both manage in ${all(partly)}. For one of you it is conversational.`,
    };
  if (factOf(fit, "no_shared_language"))
    return {
      good: false,
      short: "None in common",
      long: "You have no language in common, going by what you both listed.",
    };
  if (factOf(fit, "language_not_listed"))
    return { good: false, short: "Not listed", long: "" };
  return null;
}

/** Their level and mine, both by our own accounts. */
export function levelsOf(fit: Fit, mine: Held[]) {
  const me = mine.find((one) => one.skill.id === fit.taught.id)?.level ?? 0;
  const above = factOf(fit, "level_above")?.levels;
  if (above) return { theirs: Math.min(3, me + above), words: `${above} above you` };
  const same = factOf(fit, "same_level");
  if (same) return { theirs: same.levels ?? me, words: "The same as you" };
  const near = factOf(fit, "near_level");
  if (near) return { theirs: near.levels ?? me, words: "One apart" };
  return null;
}
export const levelName = (level: number) => LEVELS[level] ?? "";

export const KIND_WORDS: Record<FitKind | "exchange", { short: string; icon: IconName }> = {
  mentor: { short: "Can teach you", icon: "teach" },
  together: { short: "Learning it too", icon: "together" },
  can_help: { short: "You can teach them", icon: "send" },
  exchange: { short: "A swap", icon: "swap" },
};
export const kindOf = (fit: Fit) =>
  KIND_WORDS[fit.exchange && fit.kind === "mentor" ? "exchange" : fit.kind];

export const CONTACT_KIND: Record<FitKind, ContactKind> = {
  mentor: "learn_from",
  together: "together",
  can_help: "teach",
};

/** "3 hours ahead of you" */
export function aheadWords(minutes: number | null): string | null {
  if (minutes === null) return null;
  if (minutes === 0) return "The same time as yours";
  const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  const words = [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
  return `Their clock is ${words} ${minutes > 0 ? "ahead of" : "behind"} yours`;
}

/** The line above every page says already that this is a sample. */
export const placeName = (name: string) => name.replace(/^Sample: /, "");
