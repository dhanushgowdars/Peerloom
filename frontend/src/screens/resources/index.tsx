import { useEffect, useRef } from "react";
import { useRoute } from "../../app/routes";
import { useLinks, useSpaces } from "../../app/space";
import type { LearningPath, Resource } from "../../contracts";
import { useData } from "../../lib/data";
import { count, LEVELS } from "../../lib/names";
import type { SkillRef } from "../../types";
import {
  EmptyState,
  ErrorState,
  LinkButton,
  PageHead,
  Section,
  Show,
  Skeleton,
} from "../../ui";
import { useLearning } from "./facts";
import { Paths } from "./paths";
import { Saved } from "./saved";
import { Ideas, Results, SearchPanel, Terms, useArrivalAtResults, useAsked } from "./search";
import { SkillLessons } from "./skill";
import "./resources.css";

/**
 * resources?skill=<id>, resources?path=<code> for one of the two beginner paths, resources?view=saved,
 * and resources?q=<words>&level=&kind=&language= for a search.
 */
export default function Resources() {
  const { query } = useRoute();
  const { space } = useSpaces();
  const all = useData<{ items: Resource[] }>("/resources");
  const paths = useData<{ items: LearningPath[] }>("/paths");
  const known = useData<{ items: SkillRef[] }>(space && `${space.api}/skills`);
  const wanted = query.get("skill");
  // Another skill is another page: it begins at its top.
  const before = useRef(wanted);
  useEffect(() => {
    if (before.current !== wanted) scrollTo(0, 0);
    before.current = wanted;
  }, [wanted]);
  if (all.error && !all.data)
    return (
      <>
        <PageHead title="Resources" />
        <ErrorState error={all.error} retry={all.reload} />
      </>
    );
  return (
    <Show
      of={all}
      waiting={
        <>
          <PageHead title="Resources" />
          <Skeleton shape="panel" times={1} />
        </>
      }
    >
      {({ items }) => {
        if (!wanted)
          return (
            <Overview items={items} paths={paths.data?.items ?? []} path={query.get("path")} />
          );
        const skill =
          items.find((one) => one.skill.id === wanted)?.skill ??
          known.data?.items.find((one) => one.id === wanted);
        if (skill)
          return (
            <SkillLessons
              key={skill.id}
              skill={skill}
              all={items}
              path={paths.data?.items.find((one) => one.skill.id === skill.id)}
            />
          );
        if (known.loading) return <PageHead title="Resources" />;
        return (
          <>
            <PageHead title="Resources" />
            <EmptyState
              title="This skill was not found"
              action={
                <LinkButton look="main" href={`#${location.hash.slice(1).split("?")[0]}`}>
                  See all skills
                </LinkButton>
              }
            >
              It may belong to another community.
            </EmptyState>
          </>
        );
      }}
    </Show>
  );
}

type Whole = { items: Resource[]; paths: LearningPath[]; path: string | null };

/** The address keeps the view and the search, so Back and reloading lead to the same page. */
function Overview(props: Whole) {
  const { items } = props;
  const links = useLinks();
  const asked = useAsked();
  useArrivalAtResults(asked);
  const saved = useRoute().query.get("view") === "saved";
  const views = [
    { name: "Find lessons", href: links.resources(), on: !saved },
    { name: "Saved and finished", href: links.resources({ view: "saved" }), on: saved },
  ];
  return (
    <>
      <PageHead
        title="Resources"
        aside={
          <nav className="resources-views" aria-label="Resources">
            {views.map((one) => (
              <a key={one.name} href={one.href} aria-current={one.on ? "page" : undefined}>
                {one.name}
              </a>
            ))}
          </nav>
        }
      />
      {saved ? (
        <Saved items={items} />
      ) : (
        <>
          <SearchPanel asked={asked} />
          <Terms />
          {asked.q ? (
            <Results asked={asked} lessons={items} />
          ) : (
            <>
              <Ideas />
              <Library {...props} />
            </>
          )}
        </>
      )}
    </>
  );
}

/** The lessons that Peerloom chose, by skill, and the two shared paths. */
function Library({ items, paths, path }: Whole) {
  const links = useLinks();
  const learning = useLearning();
  const mine = new Set(learning.map((one) => one.skill.id));
  const names = [...new Map(items.map((one) => [one.skill.id, one.skill])).values()]
    .filter((one) => !mine.has(one.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const own = paths.find((one) => mine.has(one.skill.id))?.path ?? null;
  const number = (id: string) => items.filter((one) => one.skill.id === id).length;
  return (
    <>
      <Section title="Checked by Peerloom">
        <p className="soft resources-about">
          {items.length} free lessons from other sites. We opened every link, and set the level by
          hand.
        </p>
        <ul className="resources-mine" aria-label="What you are learning">
          {learning.map((one) => (
            <li key={one.id}>
              <a href={links.resources({ skill: one.skill.id })}>
                <b>{one.skill.name}</b>
                <span>
                  {number(one.skill.id) ? count(number(one.skill.id), "lesson") : "No lesson yet"}
                </span>
                <small>
                  You are learning this
                  {one.level != null && `. Your level: ${(LEVELS[one.level] ?? "").toLowerCase()}`}
                </small>
              </a>
            </li>
          ))}
        </ul>
        <ul className="resources-skills">
          {names.map((one) => (
            <li key={one.id}>
              <a href={links.resources({ skill: one.id })}>
                <b>{one.name}</b> <span>{count(number(one.id), "lesson")}</span>
              </a>
            </li>
          ))}
        </ul>
      </Section>
      {paths.length > 0 && (
        <Section title="Shared paths">
          <Paths items={paths} chosen={path ?? own} />
        </Section>
      )}
    </>
  );
}
