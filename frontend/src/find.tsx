import { useState } from "react";
import { get, post } from "./api";
import { AskForm, nextShared, SwapForm, usePeople } from "./asking";
import { SkillField, useSkillList } from "./profile";
import type {
  Gap,
  Graph,
  Lens,
  Link,
  OpenSession,
  Path,
  Reason,
  Ref,
  SkillRef,
  Space,
  Suggestion,
  Suggestions,
  WhatIf,
} from "./types";
import { Act, count, DAYS, Form, LevelField, names, Show, useLoad, When } from "./ui";

/** Say why, in words. The API sends facts, never a score. */
export function Reasons({ reasons, zone }: { reasons: Reason[]; zone?: string }) {
  const skills = (reason: Reason) => reason.skills.map((s) => s.name).join(", ");
  const say = (reason: Reason): string => {
    switch (reason.code) {
      case "teaches_skill":
        return `Teaches ${skills(reason)}`;
      case "related_skill":
        return `Related skill: teaches ${reason.skills.map((s) => s.name).join(", related to ")}`;
      case "level_above":
        return `${count(reason.levels ?? 0, "level")} above you, by their own account`;
      case "serves_goal":
        return `Fits your goal: ${reason.goals.join("; ")}`;
      case "shared_time":
        return `Both free: ${reason.times
          .map((t) => `${DAYS[t.weekday]} ${t.start} to ${t.end}`)
          .join(", ")}${zone ? ` (${zone})` : ""}`;
      case "can_swap":
        return `Wants to learn what you teach: ${skills(reason)}`;
      case "no_shared_time":
        return "No shared free time is known. You can still suggest a time.";
    }
  };
  return (
    <ul>
      {reasons.map((reason) => (
        <li key={reason.code}>{say(reason)}</li>
      ))}
    </ul>
  );
}

export function FindPage({ space }: { space: Space }) {
  const [skill, setSkill] = useState("");
  const list = useSkillList(space);
  return (
    <Show of={list}>
      {(skills) => (
        <>
          <h2>People who could teach you</h2>
          <Form
            label="Show"
            keep
            submit={async (v) => {
              setSkill(v.text("skill"));
            }}
          >
            <SkillField skills={skills} any="Everything I want to learn" value={skill} />
          </Form>
          <Found space={space} skill={skill} />
          <OpenSeats space={space} skill={skill} />
          <Connections space={space} />
          <HowConnected space={space} skills={skills} />
          <TryASkill space={space} skills={skills} />
        </>
      )}
    </Show>
  );
}

function Found({ space, skill }: { space: Space; skill: string }) {
  const base = `#/space/${space.id}`;
  const found = useLoad(
    () => get<Suggestions>(`/spaces/${space.id}/suggestions${skill && `?skill_id=${skill}`}`),
    [space.id, skill],
  );
  return (
    <Show of={found}>
      {({ items, total, gaps, hints, time_zone }) => (
        <>
          {hints.includes("add_skills_to_learn") && !skill && (
            <p>
              <a href={`${base}/profile`}>Add a skill you want to learn</a> to see suggestions.
            </p>
          )}
          {hints.includes("add_free_time") && (
            <p>
              <a href={`${base}/profile`}>Add your free time</a> to see when you could both meet.
            </p>
          )}
          {gaps.map((gap) => (
            <GapText key={gap.skill.id} gap={gap} />
          ))}
          {items.length > 0 && (
            <p>
              Showing {items.length} of {count(total, "person", "people")}. The first fits best by
              the reasons shown. It is not a judgement of anyone.
            </p>
          )}
          {items.map((item) => (
            <SuggestionCard
              key={item.person.id + item.wanted.id}
              space={space}
              item={item}
              zone={time_zone}
            />
          ))}
        </>
      )}
    </Show>
  );
}

function GapText({ gap }: { gap: Gap }) {
  if (!gap.teachers)
    return <p>Nobody in this space teaches {gap.skill.name} yet. An organiser can see this gap.</p>;
  const why = [
    gap.closed && `${gap.closed} not taking requests`,
    gap.not_above && `${gap.not_above} not above your level`,
    gap.full && `${gap.full} with a full week`,
  ].filter(Boolean);
  return (
    <p>
      Nobody can be suggested for {gap.skill.name} now: {why.join(", ")}.
    </p>
  );
}

function SuggestionCard(props: { space: Space; item: Suggestion; zone: string }) {
  const { space, item, zone } = props;
  const start = nextShared(item.reasons, zone);
  const canSwap = item.reasons.some((reason) => reason.code === "can_swap");
  return (
    <article>
      <h3>
        {item.person.display_name}: {item.taught.name}
        {item.related && ` (related to ${item.wanted.name})`}
      </h3>
      <Reasons reasons={[...item.reasons, ...item.warnings]} zone={zone} />
      <details>
        <summary>
          Ask {item.person.display_name} to teach me {item.taught.name}
        </summary>
        <AskForm space={space} to={item.person} skill={item.taught} start={start} />
      </details>
      {canSwap && (
        <details>
          <summary>Propose a swap to {item.person.display_name}</summary>
          <SwapForm space={space} to={item.person} skill={item.taught} start={start} />
        </details>
      )}
    </article>
  );
}

function OpenSeats({ space, skill }: { space: Space; skill: string }) {
  const open = useLoad(
    () =>
      get<{ items: OpenSession[] }>(
        `/spaces/${space.id}/sessions/open${skill && `?skill_id=${skill}`}`,
      ),
    [space.id, skill],
  );
  return (
    <>
      <h2>Sessions with a free seat</h2>
      <Show of={open}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((session) => (
                <li key={session.id}>
                  {session.skill.name} with {session.teacher.display_name},{" "}
                  <When from={session.starts_at} to={session.ends_at} />,{" "}
                  {count(session.seats_free, "seat")} free{" "}
                  <Act
                    act={async () => {
                      await post(`/spaces/${space.id}/sessions/${session.id}/seats`);
                      location.hash = `#/space/${space.id}/sessions/${session.id}`;
                    }}
                  >
                    Take a seat
                  </Act>
                </li>
              ))}
            </ul>
          ) : (
            <p>None now.</p>
          )
        }
      </Show>
    </>
  );
}

const LINKS: Record<Link["kind"], string> = {
  teaches: "teaches",
  wants: "wants to learn",
  related: "is related to",
  needed_first: "is useful before",
  learned: "learned",
};
const nameOf = (node?: Ref | SkillRef) =>
  !node ? "someone" : "name" in node ? node.name : node.display_name;

function Connections({ space }: { space: Space }) {
  const [lens, setLens] = useState<Lens>("help_me");
  const graph = useLoad(
    () => get<Graph>(`/spaces/${space.id}/graph?lens=${lens}`),
    [space.id, lens],
  );
  return (
    <>
      <h2>My connections, as a list</h2>
      <label>
        Show
        <select value={lens} onChange={(event) => setLens(event.target.value as Lens)}>
          <option value="help_me">People who can help me</option>
          <option value="help_others">People I can help</option>
          <option value="completed">People I have had a session with</option>
        </select>
      </label>
      <Show of={graph}>
        {(data) => {
          const nodes = new Map<string, Ref | SkillRef>(
            [data.me, ...data.people, ...data.skills].map((node) => [node.id, node]),
          );
          return data.links.length ? (
            <ul>
              {data.links.map((link) => (
                <li key={link.kind + link.source + link.target}>
                  {nameOf(nodes.get(link.source))} {LINKS[link.kind]}{" "}
                  {nameOf(nodes.get(link.target))}
                </li>
              ))}
              {data.connections.map((item) => (
                <li key={item.person_id + item.skill_id + item.state + item.i_teach}>
                  {nameOf(nodes.get(item.person_id))} and you: {item.state},{" "}
                  {nameOf(nodes.get(item.skill_id))}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing here yet.</p>
          );
        }}
      </Show>
    </>
  );
}

function HowConnected({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const people = usePeople(space);
  const [path, setPath] = useState<Path>();
  return (
    <>
      <h2>How am I connected to…</h2>
      <Show of={people}>
        {(members) => (
          <Form
            label="Show the connection"
            keep
            submit={async (v) =>
              setPath(await get<Path>(`/spaces/${space.id}/graph/path?to=${v.text("to")}`))
            }
          >
            <label>
              Person or skill
              <select name="to" required>
                <option value="">Choose</option>
                {[...members, ...skills].map((node) => (
                  <option key={node.id} value={node.id}>
                    {nameOf(node)}
                  </option>
                ))}
              </select>
            </label>
          </Form>
        )}
      </Show>
      {path && !path.connected && <p>There is no connection yet.</p>}
      {path?.connected && <p>{path.nodes.map(nameOf).join(" → ")}</p>}
    </>
  );
}

function TryASkill({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const [result, setResult] = useState<WhatIf>();
  return (
    <>
      <h2>What if I learned…</h2>
      <p>A preview. Nothing is saved.</p>
      <Form
        label="Preview"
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
      {result && (
        <ul>
          <li>You could help: {names(result.can_help) || "nobody new"}</li>
          <li>New swaps: {names(result.new_swaps) || "none"}</li>
          {result.ended_swaps.length > 0 && (
            <li>Swaps that would no longer fit: {names(result.ended_swaps)}</li>
          )}
        </ul>
      )}
    </>
  );
}
