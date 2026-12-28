import { all, get, patch, remove } from "./api";
import { nextShared } from "./asking";
import { PathWords } from "./connections";
import { AskOrSwap } from "./discover";
import { Icon } from "./icons";
import { Reasons } from "./reasons";
import type { HeldSkill, Leaving, Member, Path, Session, Space, Suggestions } from "./types";
import { Act, Confirm, count, Empty, say, Show, useLoad, When } from "./ui";
import { Level, PersonSwatch } from "./weave";

type Profile = Member & { skills: HeldSkill[] };

export const leavingEffects = (found: Leaving): string[] =>
  [
    found.sessions_cancelled && `${count(found.sessions_cancelled, "coming session")} cancelled`,
    found.seats_given_up && `${count(found.seats_given_up, "seat")} given up`,
    found.requests_closed && `${count(found.requests_closed, "request")} closed`,
    found.people_affected &&
      `${count(found.people_affected, "other person", "other people")} affected`,
  ].filter((effect) => typeof effect === "string");

export function LeavingEffects({ found }: { found: Leaving }) {
  const effects = leavingEffects(found);
  if (!effects.length) return <p>No sessions, requests or other people are affected.</p>;
  return (
    <ul>
      {effects.map((effect) => (
        <li key={effect}>{effect}</li>
      ))}
    </ul>
  );
}

export function PersonPage({ space, id }: { space: Space; id: string }) {
  const path = `/spaces/${space.id}/members/${id}`;
  const load = useLoad(() => get<Profile>(path), [path]);
  const me = id === space.my_membership_id;
  return (
    <>
      <p className="crumb">
        <a href={`#/space/${space.id}/people`}>
          <Icon name="back" size={18} /> People
        </a>
      </p>
      <Show of={load}>
        {(person) => (
          <>
            <div className="person-head">
              <PersonSwatch person={person} size={96} />
              <div>
                <h1>{person.display_name}</h1>
                <p className="soft">
                  {person.role === "organiser" ? "Organiser" : "Member"} of {space.name}
                  {me && ". This is what others see of you."}
                </p>
                {me && <a href={`#/space/${space.id}/profile`}>Change my skills and time</a>}
              </div>
            </div>
            <div className="person-cols">
              <div>
                {!me && <WhyThem space={space} person={person} />}
                <SkillList title="Teaches" person={person} direction="teach" />
                <SkillList title="Wants to learn" person={person} direction="learn" />
                <p className="soft small-text">Levels are what people say about themselves.</p>
              </div>
              {!me && (
                <div>
                  <HowWeConnect space={space} id={id} />
                  <Together space={space} id={id} />
                  {space.my_role === "organiser" && (
                    <Manage space={space} person={person} path={path} reload={load.reload} />
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </Show>
    </>
  );
}

function SkillList(props: { title: string; person: Profile; direction: string }) {
  const some = props.person.skills.filter((held) => held.direction === props.direction);
  return (
    <section>
      <h2>{props.title}</h2>
      {some.length ? (
        <ul className="rows">
          {some.map((held) => (
            <li key={held.skill.id} className="skill-row">
              <span className={`tag ${held.direction === "teach" ? "offer" : "want"}`}>
                {held.skill.name}
              </span>
              <Level level={held.level} target={held.target_level} />
              {held.direction === "teach" && !held.open_to_requests && (
                <span className="soft small-text">Not taking requests</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="soft">Nothing listed.</p>
      )}
    </section>
  );
}

/** The reasons when they are suggested, and otherwise each open skill to ask about. */
function WhyThem({ space, person }: { space: Space; person: Profile }) {
  const found = useLoad(
    () => get<Suggestions>(`/spaces/${space.id}/suggestions?limit=100`),
    [space.id],
  );
  const open = person.skills.filter((held) => held.direction === "teach" && held.open_to_requests);
  return (
    <Show of={found}>
      {({ items, time_zone }) => {
        const item = items.find((one) => one.person.id === person.id);
        const others = open.filter((held) => held.skill.id !== item?.taught.id);
        return (
          <>
            {item && (
              <section className="panel">
                <h2>Why {person.display_name} fits what you want</h2>
                <Reasons reasons={[...item.reasons, ...item.warnings]} zone={time_zone} />
                <AskOrSwap
                  space={space}
                  to={person}
                  skill={item.taught}
                  start={nextShared(item.reasons, time_zone)}
                  back={item.reasons.find((reason) => reason.code === "can_swap")?.skills}
                />
              </section>
            )}
            {others.length > 0 && (
              <section>
                <h2>{item ? "You can also ask about" : `Ask ${person.display_name}`}</h2>
                {others.map((held) => (
                  <div key={held.skill.id} className="ask-other">
                    <AskOrSwap space={space} to={person} skill={held.skill} quiet />
                  </div>
                ))}
              </section>
            )}
          </>
        );
      }}
    </Show>
  );
}

function HowWeConnect({ space, id }: { space: Space; id: string }) {
  const path = useLoad(() => get<Path>(`/spaces/${space.id}/graph/path?to=${id}`), [space.id, id]);
  return (
    <section>
      <h2>How you are connected</h2>
      <Show of={path}>
        {(data) =>
          data.connected ? (
            <PathWords path={data} />
          ) : (
            <p className="soft">There is no connection through skills yet.</p>
          )
        }
      </Show>
    </section>
  );
}

const DONE: Partial<Record<Session["status"], string>> = {
  confirmed: "agreed",
  completed: "took place",
  cancelled: "cancelled",
  not_held: "did not take place",
  unconfirmed: "unconfirmed",
};

function Together({ space, id }: { space: Space; id: string }) {
  const both = useLoad(async () => {
    const [coming, past] = await Promise.all([
      all<Session>(`/spaces/${space.id}/sessions?when=upcoming`),
      all<Session>(`/spaces/${space.id}/sessions?when=past`),
    ]);
    return [...coming, ...past].filter(
      (one) => one.teacher.id === id || (one.i_teach && one.learners.some((who) => who.id === id)),
    );
  }, [space.id, id]);
  return (
    <section>
      <h2>Your sessions together</h2>
      <Show of={both}>
        {(sessions) =>
          sessions.length ? (
            <ul className="rows">
              {sessions.map((session) => (
                <li key={session.id}>
                  <a href={`#/space/${space.id}/sessions/${session.id}`}>
                    {session.i_teach ? "You teach" : "You learn"} {session.skill.name}
                  </a>
                  <p className="soft small-text">
                    <When from={session.starts_at} to={session.ends_at} />, {DONE[session.status]}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="None yet." />
          )
        }
      </Show>
    </section>
  );
}

function Manage(props: {
  space: Space;
  person: Profile;
  path: string;
  reload: () => Promise<void>;
}) {
  const { space, person, path, reload } = props;
  const promote = person.role === "member";
  return (
    <section>
      <h2>As an organiser</h2>
      <div className="actions">
        <Act
          act={async () => {
            await patch(path, { role: promote ? "organiser" : "member" });
            say(`${person.display_name} is now ${promote ? "an organiser" : "a member"}.`);
            await reload();
          }}
        >
          Make {person.display_name} {promote ? "an organiser" : "a member"}
        </Act>
        <Confirm
          kind="danger"
          open={`Remove ${person.display_name}`}
          title={`Remove ${person.display_name}?`}
          confirm={`Remove ${person.display_name}`}
          prepare={() => get<Leaving>(`${path}/leaving-preview`)}
          body={(found) => (
            <>
              <p>
                The skills, goals and free time of {person.display_name} in this space will be
                deleted. This cannot be undone. To return, they need a new invite.
              </p>
              <LeavingEffects found={found} />
            </>
          )}
          act={async () => {
            await remove(path);
            say(`${person.display_name} was removed.`);
            location.hash = `#/space/${space.id}/people`;
          }}
        />
      </div>
    </section>
  );
}
