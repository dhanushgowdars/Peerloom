// The lessons for one skill, from new to it to advanced.
import { useState } from "react";
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import type { LearningPath, Resource } from "../../contracts";
import { useData } from "../../lib/data";
import { languageName, LEVELS } from "../../lib/names";
import { dayName } from "../../lib/time";
import type { SkillRef } from "../../types";
import {
  Button,
  Buttons,
  EmptyState,
  FilterChip,
  LinkButton,
  PageHead,
  Panel,
  Portrait,
  Select,
} from "../../ui";
import { KIND, toDate, useFinding, useLearning, useMark, useMyLanguages } from "./facts";
import { Lesson } from "./lesson";

export function SkillLessons(props: { skill: SkillRef; all: Resource[]; path?: LearningPath }) {
  const { skill, all, path } = props;
  const links = useLinks();
  const finding = useFinding(skill);
  const [language, setLanguage] = useState("");
  const [saved, setSaved] = useState(false);
  const [foreign, setForeign] = useState(false);
  const mine = useMyLanguages();
  const held = useLearning().find((one) => one.skill.id === skill.id);
  const level = held?.level;

  const here = all.filter((one) => one.skill.id === skill.id);
  const languages = [...new Set(here.map((one) => one.language))];
  // A lesson in a language I read comes before one that I may not understand.
  const rank = (one: Resource) => {
    const at = mine.indexOf(one.language);
    return at >= 0 ? at : one.language === "en" ? mine.length : mine.length + 1;
  };
  // Those wait behind a button, unless there is nothing else.
  const other = here.filter((one) => rank(one) > mine.length);
  const hidden =
    !language && !saved && !foreign && other.length && other.length < here.length ? other : [];
  const shown = here
    .filter((one) => !hidden.includes(one))
    .filter((one) => (!language || one.language === language) && (!saved || one.saved))
    .sort((a, b) => rank(a) - rank(b) || a.level_to - b.level_to);
  const from = level ?? 0;
  const next =
    shown.find((one) => !one.finished && one.level_from <= from && one.level_to > from) ??
    shown.find((one) => !one.finished && one.level_to > from);

  const asked = new URLSearchParams({ skill_id: skill.id });
  if (level != null) asked.set("level", String(level));
  const wanted = language || mine[0];
  if (wanted) asked.set("language", wanted);
  const search = useData<{ search_url: string | null }>(`/resources?${asked}`).data?.search_url;
  const videos = links.resources({
    q: skill.name,
    level: level == null ? "" : ["beginner", "beginner", "intermediate", "advanced"][level],
    language: mine[0],
  });
  const checked = here.map((one) => one.checked_on).sort()[0];
  return (
    <>
      <PageHead title={`Learn ${skill.name}`}>
        <a href={links.resources()}>All skills</a>
      </PageHead>
      {next ? (
        <Next of={next} level={level} aim={held?.target_level} />
      ) : here.length === 0 ? (
        <EmptyState
          title={`No lesson for ${skill.name} yet`}
          action={
            <Buttons>
              <LinkButton look="main" icon="find" href={videos}>
                Find videos here
              </LinkButton>
              {search && (
                <LinkButton look="soft" href={search} outside>
                  Search on YouTube
                </LinkButton>
              )}
            </Buttons>
          }
        >
          Search on YouTube, or learn it with someone here. Nobody checked the search results.
        </EmptyState>
      ) : null}
      {path && (
        <a className="resources-to-path" href={links.resources({ path: path.path })}>
          <b>{path.title}</b>
          <span>{path.steps.length} steps that two people do with each other</span>
        </a>
      )}
      {here.length > 0 && (
        <>
          <div className="resources-filter">
            <h2>All lessons, step by step</h2>
            <div>
              {languages.length > 1 && (
                <Select
                  label="Language"
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                  options={[
                    { value: "", label: mine.length ? "All, yours first" : "All" },
                    ...languages.map((one) => ({ value: one, label: languageName(one) })),
                  ]}
                />
              )}
              {(saved || here.some((one) => one.saved)) && (
                <FilterChip on={saved} onChange={setSaved}>
                  Saved
                </FilterChip>
              )}
            </div>
          </div>
          {shown.length === 0 && (
            <EmptyState
              small
              title="No lesson fits these choices"
              action={
                <Button
                  look="soft"
                  onClick={() => {
                    setLanguage("");
                    setSaved(false);
                  }}
                >
                  Show all lessons
                </Button>
              }
            />
          )}
          <ol className="resources-levels">
            {LEVELS.map((name, i) => {
              const lessons = shown.filter((one) => one.level_from === i);
              const marks = i === level || i === held?.target_level;
              if (!lessons.length && !marks) return null;
              return (
                <li key={name} className={i === level ? "is-now" : undefined}>
                  <h3>
                    {name}
                    {i === level && <small>You are here</small>}
                    {i === held?.target_level && i !== level && <small>Your aim</small>}
                  </h3>
                  {lessons.length ? (
                    <ul>
                      {lessons.map((one) => (
                        <Lesson key={one.id} of={one} />
                      ))}
                    </ul>
                  ) : (
                    <p className="soft">No lesson begins at this level.</p>
                  )}
                </li>
              );
            })}
          </ol>
          {hidden.length > 0 && (
            <Button look="soft" className="resources-more" onClick={() => setForeign(true)}>
              Show {hidden.length} more in other languages
            </Button>
          )}
        </>
      )}
      <div className="resources-end">
        <div>
          <h2>Learn it with someone</h2>
          <p>Some people learn {skill.name} at the same time as you, others can teach it.</p>
          <LinkButton look="ink" href={finding}>
            Find someone to learn this with
          </LinkButton>
        </div>
        {search && here.length > 0 && (
          <div>
            <h2>Nothing fits?</h2>
            <p>Search on YouTube. Nobody checked these results.</p>
            <Buttons>
              <LinkButton look="soft" icon="find" href={videos}>
                Find videos here
              </LinkButton>
              <LinkButton look="soft" href={search} outside>
                Search on YouTube
              </LinkButton>
            </Buttons>
          </div>
        )}
      </div>
      {checked && (
        <p className="soft resources-small">
          Lessons open in a new tab, on the site of their publisher. The links on this page were
          last checked on {dayName(toDate(checked))}.
        </p>
      )}
    </>
  );
}

function Next({ of, level, aim }: { of: Resource; level?: number; aim?: number | null }) {
  const { user } = useMe();
  const { busy, mark } = useMark(of);
  return (
    <Panel tone="cobalt" label="Your next lesson" className="resources-next">
      <p>
        {level == null
          ? "A good place to begin"
          : `Next for your level, ${(LEVELS[level] ?? "").toLowerCase()}`}
      </p>
      <h2>{of.title}</h2>
      <p>
        {of.publisher}. {KIND[of.kind][0]} in {languageName(of.language)}.
      </p>
      <Buttons>
        <LinkButton look="butter" href={of.url} outside>
          Open the lesson
        </LinkButton>
        <Button
          look="clear"
          busy={busy}
          onClick={() => void mark({ finished: true }, "Marked as finished.")}
        >
          Mark as finished
        </Button>
      </Buttons>
      {level != null && (
        <div className="resources-stairs" aria-hidden="true">
          {LEVELS.map((name, i) => (
            <span key={name} className={i === level ? "is-now" : i === aim ? "is-aim" : undefined}>
              {i === level && <Portrait of={user} size="fill" shape="bare" />}
              <i>{name}</i>
            </span>
          ))}
        </div>
      )}
    </Panel>
  );
}
