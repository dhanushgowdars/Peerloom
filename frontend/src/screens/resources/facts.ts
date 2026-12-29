import { useLinks, useSpaces } from "../../app/space";
import type { LearnerProfile, Resource } from "../../contracts";
import { put } from "../../lib/api";
import { useAction } from "../../lib/action";
import { useData } from "../../lib/data";
import { LEVELS } from "../../lib/names";
import type { MySkill, SkillRef } from "../../types";
import { type IconName, say } from "../../ui";

export const KIND: Record<Resource["kind"], [string, IconName]> = {
  video: ["Video", "video"],
  playlist: ["Playlist", "playlist"],
  course: ["Course", "school"],
  article: ["Article", "article"],
  reference: ["Reference", "resources"],
  exercises: ["Exercises", "exercises"],
};

/** "Basics to Working" */
export function levelRange({ level_from, level_to }: Resource) {
  const [from, to] = [LEVELS[level_from] ?? "", LEVELS[level_to] ?? ""];
  return from === to ? from : `${from} to ${to}`;
}

/** "2026-12-29", as a day without a time. */
export function toDate(text: string) {
  const [year = 0, month = 1, date = 1] = text.split("-").map(Number);
  return { year, month, date };
}

/** The language for lessons that I chose in my profile. */
export const useLessonLanguage = () =>
  useData<LearnerProfile>("/me/learner-profile").data?.resource_language ?? "";

// Words that say what someone wants, and not what it is about.
const PLAIN = new Set(
  "a an and basics beginner beginners course for from how i in introduction learn learning lesson lessons my of on or the to tutorial tutorials video videos what with".split(" "),
);
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];

/**
 * The checked lessons that fit what someone searched for: by skill or by title, those in a
 * language I read first.
 */
export function matching(items: Resource[], asked: string, languages: string[]): Resource[] {
  const said = ` ${words(asked).join(" ")} `;
  const wanted = words(asked).filter((word) => !PLAIN.has(word));
  if (!wanted.length) return [];
  const inTitle = (one: Resource) => {
    const title = new Set(words(one.title));
    return wanted.filter((word) => title.has(word)).length;
  };
  const order = [...languages, "en"];
  const rank = (one: Resource) => (order.indexOf(one.language) + 1 || order.length + 1) - 1;
  return items
    .filter(
      (one) =>
        said.includes(` ${words(one.skill.name).join(" ")} `) || inTitle(one) === wanted.length,
    )
    .sort(
      (a, b) =>
        rank(a) - rank(b) || inTitle(b) - inTitle(a) || a.level_from - b.level_from,
    );
}

/** The languages someone reads in, the one they chose for lessons first. */
export function useMyLanguages(): string[] {
  const profile = useData<LearnerProfile>("/me/learner-profile").data;
  if (!profile) return [];
  const spoken = profile.languages.map((one) => one.code);
  return [...new Set([profile.resource_language, ...spoken].filter((one) => one != null))];
}

/** What I want to learn here, with my level and my aim. Nothing without a community. */
export function useLearning(): MySkill[] {
  const { space } = useSpaces();
  const mine = useData<{ items: MySkill[] }>(space && `${space.api}/me/skills`);
  return (mine.data?.items ?? []).filter((one) => one.direction === "learn");
}

export function useMark(one: Resource) {
  const { busy, error, run } = useAction();
  const mark = async (next: { saved?: boolean; finished?: boolean }, words: string) => {
    const { saved, finished } = one;
    if (await run(() => put(`/resources/${one.id}/mark`, { saved, finished, ...next }))) say(words);
  };
  return { busy, error, mark };
}

/** Where someone to learn a skill with is found. Without a community, that comes first. */
export function useFinding(skill: SkillRef) {
  const { space } = useSpaces();
  const links = useLinks();
  return space && !space.isPair
    ? links.discover({ relationship: "together", skill: skill.id })
    : links.communities;
}
