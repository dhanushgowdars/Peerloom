// The coloured half of each step. It shows what the person has said so far, and who that reaches.
import type { ReactNode } from "react";
import { useSpaces } from "../../app/space";
import { linksFor, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useAll, useData } from "../../lib/data";
import { firstName } from "../../lib/names";
import type { Member, Ref, Suggestions } from "../../types";
import { Portrait, type Who } from "../../ui";
import { groundOf } from "../../ui/portrait";

export type Stander = {
  who: Who;
  name?: string;
  /** What is known about them here, in a few words. */
  says?: ReactNode;
  way?: "learn" | "teach";
};

export function Scene(props: {
  tone: "butter" | "cobalt" | "sky" | "mint" | "soft" | "ink" | "own";
  children?: ReactNode;
  people?: Stander[];
}) {
  const { user } = useMe();
  const { tone, people = [] } = props;
  const ground = tone === "own" ? `ground-${groundOf(user.display_name)}` : `is-${tone}`;
  return (
    <aside className={`welcome-scene ${ground}`} aria-label="What you have said so far">
      <div className="welcome-words">{props.children}</div>
      <ul className={`welcome-people has-${people.length}`}>
        {people.map((one, i) => (
          <li key={`${one.who.display_name}${i}`}>
            {one.says && <p className={`welcome-says is-${one.way ?? "plain"}`}>{one.says}</p>}
            <Figure of={one.who} />
            <b>{one.name ?? firstName(one.who.display_name)}</b>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Someone without a drawing also stands here as a person, with their initials as the face. */
export const Figure = ({ of }: { of: Who }) =>
  of.portrait ? (
    <Portrait of={of} size="fill" shape="bare" />
  ) : (
    <span className="welcome-figure">
      <i />
      <Portrait of={of} size="fill" shape="round" />
    </span>
  );

/** The community that these steps are about: the one that was just joined, or the last one. */
export function useHere() {
  const { space, spaces } = useSpaces();
  const { query } = useRoute();
  const mine = spaces.data?.items;
  const found =
    mine?.find((one) => one.id === query.get("in")) ??
    mine?.find((one) => one.id === space?.id) ??
    mine?.[0];
  return found ? {
        ...found,
        name: found.name.replace(/^Sample: /, ""), // Every page of it says so already.
        api: `/spaces/${found.id}`, links: linksFor(found.id) } : null;
}
export type Here = NonNullable<ReturnType<typeof useHere>>;

/** Real people of the community who fit. Someone can be there twice, for two skills. */
export function useReach(here: Here | null) {
  const found = useData<Suggestions>(here && `${here.api}/suggestions?relationship=any&limit=100`);
  return { items: found.data?.items ?? [], ready: found.data !== undefined };
}
export type Fit = ReturnType<typeof useReach>["items"][number];

export function once(fits: Fit[]) {
  const seen = new Set<string>();
  return fits.filter(({ person }) => !seen.has(person.id) && seen.add(person.id));
}

export const useMembers = (here: Here | null) => useAll<Member>(here && `${here.api}/members`);

export const isTogether = (fit: Fit) => fit.relationship === "together";
export const fitWords = (fit: Fit) =>
  isTogether(fit) ? `Also learning ${fit.wanted.name}` : `Can teach ${fit.taught.name}`;

/** People who want what I can teach. */
export function useLearners(here: Here | null) {
  const graph = useData<{ people: Ref[]; people_total: number }>(
    here && `${here.api}/graph?lens=help_others&limit=6`,
  );
  return { people: graph.data?.people ?? [], total: graph.data?.people_total ?? 0 };
}
