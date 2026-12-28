import { useEffect, useState } from "react";
import { get, post } from "./api";
import { AskForm, nextShared, SwapForm } from "./asking";
import { GraphPicture, SMALL_VIEW } from "./graph";
import { Icon } from "./icons";
import { useSkillList } from "./profile";
import { Offer, Reasons, Want } from "./reasons";
import type {
  Gap,
  Graph,
  MySkill,
  OpenSession,
  Reason,
  Ref,
  SkillRef,
  Space,
  Suggestion,
  Suggestions,
} from "./types";
import { Act, count, DayBlock, Empty, PageHead, say, Show, useLoad, When } from "./ui";
import { PersonSwatch } from "./weave";

export function DiscoverPage({ space, skill }: { space: Space; skill: string }) {
  const base = `#/space/${space.id}`;
  const list = useSkillList(space);
  const mine = useLoad(
    () => get<{ items: MySkill[] }>(`/spaces/${space.id}/me/skills`),
    [space.id],
  );
  const wanted = (mine.data?.items ?? [])
    .filter((held) => held.direction === "learn")
    .map((held) => held.skill);
  const choose = (id: string) => {
    location.hash = `${base}/find${id && `/${id}`}`;
  };
  return (
    <>
      <PageHead title="People who could teach you">
        <p className="soft">
          The first fits best by the reasons shown. It is not a judgement of anyone.
        </p>
      </PageHead>
      <div className="filter">
        <nav aria-label="Skills I want to learn">
          <a href={`${base}/find`} aria-current={skill ? undefined : "true"}>
            Everything I want
          </a>
          {wanted.map((one) => (
            <a
              key={one.id}
              href={`${base}/find/${one.id}`}
              aria-current={skill === one.id ? "true" : undefined}
            >
              {one.name}
            </a>
          ))}
        </nav>
        <Show of={list}>
          {(skills) => (
            <label className="filter-other">
              <span className="unseen">Any other skill</span>
              <select
                value={wanted.some((one) => one.id === skill) ? "" : skill}
                onChange={(event) => choose(event.target.value)}
              >
                <option value="">Any other skill</option>
                {skills.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </Show>
      </div>
      <Found space={space} skill={skill} />
      <OpenSeats space={space} skill={skill} />
    </>
  );
}

const FIRST = 8;

function Found({ space, skill }: { space: Space; skill: string }) {
  const base = `#/space/${space.id}`;
  const [limit, setLimit] = useState(FIRST);
  const [lit, setLit] = useState<string>();
  const found = useLoad(
    () =>
      get<Suggestions>(
        `/spaces/${space.id}/suggestions?limit=${limit}${skill && `&skill_id=${skill}`}`,
      ),
    [space.id, skill, limit],
  );
  useEffect(() => setLimit(FIRST), [skill]);
  return (
    <Show of={found}>
      {({ items, total, gaps, hints, time_zone }) => (
        <>
          {hints.includes("add_skills_to_learn") && !skill && (
            <Empty title="Suggestions start with something you want to learn.">
              <p>
                <a href={`${base}/profile`}>Add a skill you want to learn</a> to see suggestions, or
                choose any skill above to look around.
              </p>
            </Empty>
          )}
          {gaps.map((gap) => (
            <GapText key={gap.skill.id} gap={gap} />
          ))}
          {items.length > 0 && (
            <div className="found">
              <div>
                {hints.includes("add_free_time") && (
                  <p className="note">
                    <Icon name="clock" />
                    <span>
                      <a href={`${base}/profile`}>Add your free time</a> to see when you could both
                      meet.
                    </span>
                  </p>
                )}
                {items.map((item, n) => (
                  <SuggestionCard
                    key={item.person.id + item.wanted.id}
                    space={space}
                    item={item}
                    zone={time_zone}
                    first={n === 0}
                    lit={lit === item.person.id}
                    onLight={setLit}
                  />
                ))}
                <p className="found-more">
                  <span className="soft">
                    Showing {items.length} of {count(total, "person", "people")}.
                  </span>
                  {items.length < total && limit < 100 && (
                    <button
                      type="button"
                      className="btn quiet"
                      onClick={() => setLimit(Math.min(100, limit + 12))}
                    >
                      Show more people
                    </button>
                  )}
                </p>
              </div>
              <SmallGraph space={space} items={items} lit={lit} onLight={setLit} />
            </div>
          )}
        </>
      )}
    </Show>
  );
}

/** The people in the list, in one picture. Pointing at either one shows both. */
function SmallGraph(props: {
  space: Space;
  items: Suggestion[];
  lit?: string;
  onLight: (id?: string) => void;
}) {
  const { space, items } = props;
  const base = `#/space/${space.id}`;
  const all = useLoad(
    () => get<Graph>(`/spaces/${space.id}/graph?lens=help_me&limit=100`),
    [space.id],
  );
  if (!all.data) return null; // It only repeats the list, so a failure is not worth a message.
  const skills = new Map<string, SkillRef>();
  const links: Graph["links"] = [];
  const me = all.data.me;
  for (const { person, wanted, taught } of items) {
    if (!skills.has(wanted.id)) {
      skills.set(wanted.id, wanted);
      links.push({ kind: "wants", source: me.id, target: wanted.id });
    }
    if (taught.id !== wanted.id && !skills.has(taught.id)) {
      skills.set(taught.id, taught);
      links.push({ kind: "related", source: taught.id, target: wanted.id });
    }
    links.push({ kind: "teaches", source: person.id, target: taught.id });
  }
  const shown: Graph = {
    ...all.data,
    people: items.map((item) => item.person),
    skills: [...skills.values()],
    links,
  };
  return (
    <aside className="small-graph" aria-hidden="true">
      <svg className="graph" viewBox={SMALL_VIEW}>
        <GraphPicture
          graph={shown}
          lit={props.lit}
          onLight={props.onLight}
          personLink={(person) => `${base}/people/${person.id}`}
          skillLink={(id) => `${base}/find/${id}`}
          extra
          small
        />
      </svg>
      <p className="soft small-text">
        Dotted: suggested. Dashed: asked. Solid: agreed. Woven: done.
      </p>
    </aside>
  );
}

function GapText({ gap }: { gap: Gap }) {
  const why = [
    gap.closed && `${gap.closed} not taking requests`,
    gap.not_above && `${gap.not_above} not above your level`,
    gap.full && `${gap.full} with a full week`,
  ].filter(Boolean);
  return (
    <p className="note gap">
      <Icon name="seat" />
      <span>
        {gap.teachers
          ? `Nobody can be suggested for ${gap.skill.name} now: ${why.join(", ")}.`
          : `Nobody in this space teaches ${gap.skill.name} yet. An organiser can see this gap.`}
      </span>
    </p>
  );
}

const shownReasons = (item: Suggestion): Reason[] =>
  // The heading already says who teaches what.
  [...item.reasons, ...item.warnings].filter((reason) => reason.code !== "teaches_skill");

function SuggestionCard(props: {
  space: Space;
  item: Suggestion;
  zone: string;
  first: boolean;
  lit: boolean;
  onLight: (id?: string) => void;
}) {
  const { space, item, zone, first, lit, onLight } = props;
  return (
    <article
      className={`suggestion${first ? " first" : ""}${lit ? " lit" : ""}`}
      onPointerEnter={() => onLight(item.person.id)}
      onPointerLeave={() => onLight(undefined)}
    >
      <PersonSwatch person={item.person} size={first ? 72 : 48} />
      <div>
        <h2>
          <a href={`#/space/${space.id}/people/${item.person.id}`}>{item.person.display_name}</a>{" "}
          teaches {item.taught.name}
          {item.related && `, related to ${item.wanted.name}`}
        </h2>
        <Reasons reasons={shownReasons(item)} zone={zone} />
        <AskOrSwap
          space={space}
          to={item.person}
          skill={item.taught}
          start={nextShared(item.reasons, zone)}
          back={item.reasons.find((reason) => reason.code === "can_swap")?.skills}
          quiet={!first}
        />
      </div>
    </article>
  );
}

/** Two buttons that open a form in place. Only one is open at a time. */
export function AskOrSwap(props: {
  space: Space;
  to: Ref;
  skill: SkillRef;
  start?: Date;
  back?: SkillRef[];
  quiet?: boolean;
}) {
  const { space, to, skill, start, back } = props;
  const [open, setOpen] = useState<"ask" | "swap">();
  const button = (which: "ask" | "swap", label: string, kind: string) => (
    <button
      type="button"
      className={`btn ${kind}`}
      aria-expanded={open === which}
      onClick={() => setOpen(open === which ? undefined : which)}
    >
      {label}
    </button>
  );
  return (
    <>
      <div className="actions">
        {button(
          "ask",
          `Ask ${to.display_name} to teach me ${skill.name}`,
          props.quiet ? "quiet" : "main",
        )}
        {back && button("swap", `Propose a swap to ${to.display_name}`, "quiet")}
      </div>
      {open === "ask" && (
        <div className="unfold">
          <AskForm space={space} to={to} skill={skill} start={start} />
        </div>
      )}
      {open === "swap" && (
        <div className="unfold">
          <p className="exchange">
            <Offer>{skill.name}</Offer> for you,{" "}
            <Want>{back?.map((one) => one.name).join(", ")}</Want> for {to.display_name}
          </p>
          <SwapForm space={space} to={to} skill={skill} start={start} />
        </div>
      )}
    </>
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
    <section>
      <h2>Sessions with a free seat</h2>
      <Show of={open}>
        {({ items }) =>
          items.length ? (
            <ul className="rows">
              {items.map((session) => (
                <li key={session.id} className="session-row">
                  <DayBlock at={session.starts_at} />
                  <div>
                    <h3>
                      {session.skill.name} with {session.teacher.display_name}
                    </h3>
                    <p className="soft">
                      <When from={session.starts_at} to={session.ends_at} />,{" "}
                      {count(session.seats_free, "seat")} free
                    </p>
                  </div>
                  <Act
                    act={async () => {
                      await post(`/spaces/${space.id}/sessions/${session.id}/seats`);
                      say("Seat taken.");
                      location.hash = `#/space/${space.id}/sessions/${session.id}`;
                    }}
                  >
                    Take a seat
                  </Act>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="None now.">
              <p>A teacher can open more seats in a session that is already agreed.</p>
            </Empty>
          )
        }
      </Show>
    </section>
  );
}
