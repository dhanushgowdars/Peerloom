import { useState } from "react";
import { all, get, post } from "./api";
import { usePeople } from "./asking";
import { MovableGraph } from "./graph";
import { SkillField, useSkillList } from "./profile";
import type { Graph, Lens, Link, Path, Ref, Session, SkillRef, Space, WhatIf } from "./types";
import { Empty, Form, LevelField, names, PageHead, Show, useLoad, When } from "./ui";
import { PersonSwatch, Thread, type ThreadState } from "./weave";

const LINKS: Record<Link["kind"], string> = {
  teaches: "teaches",
  wants: "wants to learn",
  related: "is related to",
  needed_first: "is useful before",
  learned: "learned",
};
const LENSES: [Lens, string][] = [
  ["help_me", "People who can help me"],
  ["help_others", "People I can help"],
  ["completed", "People I have had a session with"],
];
const NOTHING: Record<Lens, string> = {
  help_me: "Nobody is linked to you yet. Links appear when you list a skill that someone teaches.",
  help_others:
    "Nobody is linked to you yet. Links appear when someone wants a skill that you teach.",
  completed: "No session has taken place yet. Each one adds a woven link here.",
};
const nameOf = (node?: Ref | SkillRef) =>
  !node ? "someone" : "name" in node ? node.name : node.display_name;

export function ConnectionsPage({ space }: { space: Space }) {
  const [lens, setLens] = useState<Lens>("help_me");
  // A phone starts with the list, because the picture needs room.
  const [narrow] = useState(() => matchMedia("(max-width: 700px)").matches);
  const [asList, setAsList] = useState(narrow);
  const [limit, setLimit] = useState(24);
  const list = useSkillList(space);
  const graph = useLoad(
    () => get<Graph>(`/spaces/${space.id}/graph?lens=${lens}&limit=${limit}`),
    [space.id, lens, limit],
  );
  const base = `#/space/${space.id}`;
  return (
    <>
      <PageHead title="Connections">
        <p className="soft">How your skills link you to other people in {space.name}.</p>
      </PageHead>
      <div className="graph-choices">
        <div className="segments" role="group" aria-label="Which people">
          {LENSES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={lens === value}
              onClick={() => {
                setLens(value);
                setLimit(24);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="segments" role="group" aria-label="How to show them">
          <button type="button" aria-pressed={!asList} onClick={() => setAsList(false)}>
            Picture
          </button>
          <button type="button" aria-pressed={asList} onClick={() => setAsList(true)}>
            List
          </button>
        </div>
      </div>
      <Show of={graph}>
        {(data) =>
          data.links.length ? (
            <>
              {asList ? (
                <ConnectionList graph={data} base={base} skills={list.data ?? []} />
              ) : (
                <div className="graph-panel">
                  <MovableGraph
                    key={lens}
                    graph={data}
                    small={narrow && data.people.length <= 12}
                    personLink={(person) => `${base}/people/${person.id}`}
                    skillLink={(id) => `${base}/find/${id}`}
                  />
                  <Legend />
                </div>
              )}
              {data.people_total > data.people.length && (
                <p className="found-more">
                  <span className="soft">
                    Showing {data.people.length} of {data.people_total} people.
                  </span>
                  {limit < 100 && (
                    <button
                      type="button"
                      className="btn quiet"
                      onClick={() => setLimit(Math.min(100, limit + 36))}
                    >
                      Show more people
                    </button>
                  )}
                </p>
              )}
            </>
          ) : (
            <Empty title={NOTHING[lens]}>
              <a href={`${base}/${lens === "completed" ? "find" : "profile"}`}>
                {lens === "completed" ? "Find someone to learn from" : "Go to my skills"}
              </a>
            </Empty>
          )
        }
      </Show>
      {lens === "completed" && <Done space={space} />}
      <Show of={list}>
        {(skills) => (
          <div className="two-ways">
            <HowConnected space={space} skills={skills} />
            <TryASkill space={space} skills={skills} />
          </div>
        )}
      </Show>
    </>
  );
}

const LEGEND: [ThreadState, string][] = [
  ["suggested", "Suggested"],
  ["requested", "Asked"],
  ["confirmed", "Agreed"],
  ["completed", "Done"],
];

function Legend() {
  return (
    <ul className="legend" aria-label="What the lines mean">
      {LEGEND.map(([state, label]) => (
        <li key={state}>
          <Thread state={state} width={46} /> {label}
        </li>
      ))}
      <li>
        <i className="line-offer" /> Teaches
      </li>
      <li>
        <i className="line-want" /> Wants to learn
      </li>
    </ul>
  );
}

const THREADS: Record<string, ThreadState> = {
  requested: "requested",
  confirmed: "confirmed",
  completed: "completed",
};
const STATE_WORDS: Record<string, string> = {
  requested: "asked",
  confirmed: "agreed",
  completed: "completed",
};

/** Everything in the picture, in words, with the same places to go. */
function ConnectionList(props: { graph: Graph; base: string; skills: SkillRef[] }) {
  const { graph, base } = props;
  const nodes = new Map<string, Ref | SkillRef>(
    // A session may have been about a skill that is not part of this view.
    [...props.skills, graph.me, ...graph.people, ...graph.skills].map((node) => [node.id, node]),
  );
  const people = new Set(graph.people.map((person) => person.id));
  const loose = graph.links.filter((link) => !people.has(link.source) && !people.has(link.target));
  const say = (link: Link) => {
    const who = link.source === graph.me.id ? "You" : nameOf(nodes.get(link.source));
    const verb =
      who === "You" ? { teaches: "teach", wants: "want to learn" }[link.kind as string] : undefined;
    return `${who} ${verb ?? LINKS[link.kind]} ${nameOf(nodes.get(link.target))}`;
  };
  return (
    <div className="connection-list">
      <ul className="rows">
        {graph.people.map((person) => (
          <li key={person.id} className="person-row">
            <PersonSwatch person={person} />
            <div>
              {person.display_name === "Former member" ? (
                <b>{person.display_name}</b>
              ) : (
                <a href={`${base}/people/${person.id}`}>{person.display_name}</a>
              )}
              <ul className="plain">
                {graph.links
                  .filter((link) => link.source === person.id || link.target === person.id)
                  .map((link) => (
                    <li key={link.kind + link.source + link.target}>{say(link)}</li>
                  ))}
                {graph.connections
                  .filter((one) => one.person_id === person.id)
                  .map((one) => (
                    <li key={one.skill_id + one.state + one.i_teach} className="status">
                      <Thread state={THREADS[one.state] ?? "suggested"} />
                      <span>
                        {person.display_name} and you: {STATE_WORDS[one.state] ?? one.state},{" "}
                        {nameOf(nodes.get(one.skill_id))}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
      {loose.length > 0 && (
        <section>
          <h2>Your side of these links</h2>
          <ul className="plain">
            {loose.map((link) => (
              <li key={link.kind + link.source + link.target}>{say(link)}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** What someone has taught and learned here so far. */
function Done({ space }: { space: Space }) {
  const past = useLoad(() => all<Session>(`/spaces/${space.id}/sessions?when=past`), [space.id]);
  return (
    <Show of={past}>
      {(sessions) => {
        const done = sessions.filter((session) => session.status === "completed");
        if (!done.length) return null;
        return (
          <section>
            <h2>Sessions that took place</h2>
            <ul className="rows">
              {done.map((session) => (
                <li key={session.id} className="done-row">
                  <Thread state="completed" />
                  <a href={`#/space/${space.id}/sessions/${session.id}`}>
                    {session.i_teach
                      ? `You taught ${session.skill.name} to ${names(session.learners) || "nobody"}`
                      : `You learned ${session.skill.name} with ${session.teacher.display_name}`}
                  </a>
                  <span className="soft">
                    <When from={session.starts_at} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      }}
    </Show>
  );
}

function HowConnected({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const people = usePeople(space);
  const [path, setPath] = useState<Path>();
  return (
    <section>
      <h2>How am I connected to…</h2>
      <Show of={people}>
        {(members) => (
          <Form
            label="Show the connection"
            kind="quiet"
            keep
            submit={async (v) =>
              setPath(await get<Path>(`/spaces/${space.id}/graph/path?to=${v.text("to")}`))
            }
          >
            <label>
              Person or skill
              <select name="to" required>
                <option value="">Choose</option>
                <optgroup label="People">
                  {members
                    .filter((one) => one.id !== space.my_membership_id)
                    .map((one) => (
                      <option key={one.id} value={one.id}>
                        {one.display_name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Skills">
                  {skills.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          </Form>
        )}
      </Show>
      <div role="status">
        {path && !path.connected && <p>There is no connection yet.</p>}
        {path?.connected && <PathWords path={path} />}
      </div>
    </section>
  );
}

/** A chain of people and skills, with what joins each pair. */
export function PathWords({ path }: { path: Path }) {
  const nodes = new Map(path.nodes.map((node) => [node.id, node]));
  return (
    <ol className="path">
      {path.links.map((link) => (
        <li key={link.kind + link.source + link.target}>
          <b>{nameOf(nodes.get(link.source))}</b> {LINKS[link.kind]}{" "}
          <b>{nameOf(nodes.get(link.target))}</b>
        </li>
      ))}
    </ol>
  );
}

function TryASkill({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const [result, setResult] = useState<WhatIf>();
  return (
    <section>
      <h2>What if I learned…</h2>
      <p className="soft">A preview. Nothing is saved.</p>
      <Form
        label="Preview"
        kind="quiet"
        keep
        submit={async (v) =>
          setResult(
            await post<WhatIf>(`/spaces/${space.id}/graph/what-if`, {
              skill_id: v.text("skill"),
              level: v.number("level"),
            }),
          )
        }
      >
        <SkillField skills={skills} label="Skill to try" />
        <LevelField name="level" label="Level I would reach" from={1} value={2} />
      </Form>
      <div role="status">
        {result && (
          <ul className="plain">
            <li>You could help: {names(result.can_help) || "nobody new"}</li>
            <li>New swaps: {names(result.new_swaps) || "none"}</li>
            {result.ended_swaps.length > 0 && (
              <li>Swaps that would no longer fit: {names(result.ended_swaps)}</li>
            )}
          </ul>
        )}
      </div>
    </section>
  );
}
