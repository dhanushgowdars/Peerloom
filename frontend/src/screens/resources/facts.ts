import { useLinks, useSpaces } from "../../app/space";
import type { LearnerProfile, Resource } from "../../contracts";
import { put } from "../../lib/api";
import { useAction } from "../../lib/action";
import { useData } from "../../lib/data";
import type { MySkill, SkillRef } from "../../types";
import { say } from "../../ui";

export const KIND: Record<Resource["kind"], string> = {
  video: "Video",
  playlist: "Video series",
  course: "Course",
  article: "Article",
  reference: "Reference",
  exercises: "Exercises",
};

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
