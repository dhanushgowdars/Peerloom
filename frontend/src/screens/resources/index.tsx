import { useEffect, useRef } from "react";
import { go, useRoute } from "../../app/routes";
import { useLinks, useSpaces } from "../../app/space";
import type { LearningPath, Resource } from "../../contracts";
import { useData } from "../../lib/data";
import { count, LEVELS } from "../../lib/names";
import type { SkillRef } from "../../types";
import {
  Combobox,
  EmptyState,
  ErrorState,
  LinkButton,
  PageHead,
  Section,
  Show,
  Skeleton,
} from "../../ui";
import { useLearning } from "./facts";
import { Lesson } from "./lesson";
import { Paths } from "./paths";
import { SkillLessons } from "./skill";
import "./resources.css";

/** resources?skill=<id>, and resources?path=<code> for one of the two beginner paths. */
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

function Overview(props: { items: Resource[]; paths: LearningPath[]; path: string | null }) {
  const { items, paths, path } = props;
  const links = useLinks();
  const learning = useLearning();
  const skills = new Map(items.map((one) => [one.skill.id, one.skill]));
  for (const one of learning) skills.set(one.skill.id, one.skill);
  const names = [...skills.values()].sort((a, b) => a.name.localeCompare(b.name));
  const saved = items.filter((one) => one.saved && !one.finished);
  const finished = items.filter((one) => one.finished);
  const own =
    paths.find((one) => learning.some((held) => held.skill.id === one.skill.id))?.path ?? null;
  const number = (id: string) => items.filter((one) => one.skill.id === id).length;
  return (
    <>
      <PageHead
        title="Resources"
        aside={
          <div className="resources-pick">
            <Combobox
              label="Lessons for a skill"
              placeholder="Choose a skill"
              value={null}
              onChange={(one) => one && go(links.resources({ skill: one.value }))}
              options={names.map((one) => ({ value: one.id, label: one.name }))}
            />
          </div>
        }
      >
        Free lessons from other sites, and two paths to walk with someone.
      </PageHead>
      {learning.length > 0 && (
        <ul className="resources-mine" aria-label="What you are learning">
          {learning.map((one) => (
            <li key={one.id}>
              <a href={links.resources({ skill: one.skill.id })}>
                <b>{one.skill.name}</b>
                <span>
                  {number(one.skill.id) ? count(number(one.skill.id), "lesson") : "No lesson yet"}
                  {one.level != null && `. Your level: ${(LEVELS[one.level] ?? "").toLowerCase()}`}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <Paths items={paths} chosen={path ?? own} />
      {saved.length > 0 && (
        <Section title="Saved for later">
          <ul>
            {saved.map((one) => (
              <Lesson key={one.id} of={one} skill />
            ))}
          </ul>
        </Section>
      )}
      <Section title="All skills with lessons">
        <ul className="resources-skills">
          {names
            .filter((one) => number(one.id))
            .map((one) => (
              <li key={one.id}>
                <a href={links.resources({ skill: one.id })}>
                  <b>{one.name}</b> <span>{number(one.id)}</span>
                </a>
              </li>
            ))}
        </ul>
      </Section>
      {finished.length > 0 && (
        <Section title="Finished">
          <ul>
            {finished.map((one) => (
              <Lesson key={one.id} of={one} skill />
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
