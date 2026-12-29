// The large field at the top: the next session, or the first useful step.
import type { ReactNode } from "react";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import { useData } from "../../lib/data";
import { firstName, listOf } from "../../lib/names";
import { dayWord, span } from "../../lib/time";
import type { Gap, Member, Session, Suggestion } from "../../types";
import {
  Buttons,
  Crowd,
  fitTitle,
  LinkButton,
  Panel,
  Portrait,
  type Who,
} from "../../ui";
import { askFor, nextShared, othersIn, swapSkill } from "./facts";

/** People stand on the lower edge of the field, the first one in front and larger. */
export const Standing = ({ people }: { people: Who[] }) => (
  <div className={`home-faces is-${people.length}`}>
    {people.map((one, i) => (
      <Portrait
        key={`${one.display_name}${i}`}
        of={one}
        size="fill"
        shape="bare"
      />
    ))}
  </div>
);

function Field(props: { label: string; people: Who[]; children: ReactNode }) {
  return (
    <Panel tone="cobalt" label={props.label} className="home-lead">
      <div className="home-lead-words">{props.children}</div>
      <Standing people={props.people} />
    </Panel>
  );
}

export function NextSession({ session }: { session: Session }) {
  const { user } = useMe();
  const links = useLinks();
  const space = useSpace();
  const others = othersIn(session, space.my_membership_id);
  const names = listOf(others.map((one) => firstName(one.display_name)));
  const zone = user.time_zone;
  const day = dayWord(session.starts_at, zone);
  const verb =
    session.kind !== "together" && session.i_teach ? "Teach" : "Learn";
  const plan = session.agenda?.trim();
  return (
    <Field label="Your next session" people={[...others.slice(0, 2), user]}>
      <p className="home-when">
        <time dateTime={session.starts_at}>
          <b>{day}</b>{" "}
          <span>{span(session.starts_at, session.ends_at, zone)}</span>
        </time>
      </p>
      <h2>
        {verb} {session.skill.name}{" "}
        {names && (verb === "Teach" ? "to" : "with")} {names}
      </h2>
      <p className="home-agenda">
        {plan || "There is no plan yet. You can both write one."}
      </p>
      <Buttons>
        {day === "Today" && session.meeting_link && !space.ended && (
          <LinkButton look="butter" href={session.meeting_link} outside>
            Join the call
          </LinkButton>
        )}
        <LinkButton
          look={day === "Today" && session.meeting_link ? "clear" : "butter"}
          href={links.session(session.id)}
        >
          {plan ? "Open the plan" : "Write a plan"}
        </LinkButton>
      </Buttons>
    </Field>
  );
}

/** Nothing is agreed, and someone fits. */
export function Meet({ one, zone }: { one: Suggestion; zone: string }) {
  const { user } = useMe();
  const links = useLinks();
  const name = firstName(one.person.display_name);
  const time = nextShared(one, zone);
  const back = swapSkill(one);
  const from = time?.from.toISOString();
  return (
    <Field label="Someone who fits" people={[one.person, user]}>
      <p className="home-when">Nothing is planned yet</p>
      <h2>{fitTitle(one)}</h2>
      <p className="home-agenda">
        {from && time
          ? `You are both free ${dayWord(from, user.time_zone).replace(/^T(?=o)/, "t")}, ${span(from, time.to.toISOString(), user.time_zone)}.`
          : back
            ? `They would like to learn ${back.name} from you.`
            : `No shared free time is known. You can still suggest a time to ${name}.`}
      </p>
      <Buttons>
        <LinkButton look="butter" href={links.ask(one.person.id, askFor(one))}>
          Find a time with {name}
        </LinkButton>
        <LinkButton look="clear" href={links.person(one.person.id)}>
          See why you fit
        </LinkButton>
      </Buttons>
    </Field>
  );
}

/** Someone who has just arrived. One question, and the people who are here already. */
export function FirstStep() {
  const { user } = useMe();
  const links = useLinks();
  const space = useSpace();
  const members = useData<{ items: Member[] }>(`${space.api}/members`);
  const here = (members.data?.items ?? []).filter(
    (one) => one.id !== space.my_membership_id,
  );
  // Those with a drawing first, because they can stand in the field.
  const faces = [...here.filter((one) => one.portrait), ...here].slice(0, 2);
  return (
    <>
      <Field
        label="Your first step"
        people={faces.length ? [...new Set(faces)] : [user]}
      >
        <h2>What do you want to learn?</h2>
        <p className="home-agenda">
          {space.partner
            ? `Then you and ${firstName(space.partner.display_name)} can agree a time for it.`
            : "Choose one skill. You then see who could teach you, and who is learning it too."}
        </p>
        <Buttons>
          <LinkButton look="butter" href={links.welcome()}>
            Choose a skill to learn
          </LinkButton>
          <LinkButton look="clear" href={links.resources()}>
            See two beginner paths
          </LinkButton>
        </Buttons>
      </Field>
      {here.length > 0 && !space.isPair && (
        <a className="home-here" href={links.community()}>
          <Crowd people={here} max={6} />
          <span>
            <b>
              {here.length === 1
                ? "One person is"
                : `${here.length} people are`}{" "}
              here already
            </b>
            Look at who they are
          </span>
        </a>
      )}
    </>
  );
}

/** Someone said what they want to learn, and nobody can be suggested. */
export function NobodyYet({ gaps }: { gaps: Gap[] }) {
  const { user } = useMe();
  const links = useLinks();
  const [gap] = gaps;
  return (
    <Field label="Your next step" people={[user]}>
      <p className="home-when">Nothing is planned yet</p>
      <h2>
        {gap
          ? `Start ${gap.skill.name} on your own`
          : "Find someone to learn with"}
      </h2>
      <p className="home-agenda">
        {gap
          ? "Nobody here can be suggested for it yet. There are lessons that you can begin with."
          : "Look through the people here, or say what else you want to learn."}
      </p>
      <Buttons>
        {gap && (
          <LinkButton
            look="butter"
            href={links.resources({ skill: gap.skill.id })}
          >
            See the lessons
          </LinkButton>
        )}
        <LinkButton
          look={gap ? "clear" : "butter"}
          href={links.discover(gap ? { skill: gap.skill.id } : {})}
        >
          {gap ? "See why" : "Find people"}
        </LinkButton>
      </Buttons>
    </Field>
  );
}

/** A pair that has ended. Nothing can be asked any more. */
export function Ended() {
  const { user } = useMe();
  const links = useLinks();
  const { partner } = useSpace();
  const name = firstName(partner?.display_name ?? "The other person");
  return (
    <Panel tone="sky" label="This pair has ended" className="home-lead">
      <div className="home-lead-words">
        <h2>You and {name} have ended this pair</h2>
        <p className="home-agenda">
          You can still read your sessions. Nothing new can be agreed.
        </p>
        <Buttons>
          <LinkButton look="ink" href={links.sessions()}>
            Read your sessions
          </LinkButton>
        </Buttons>
      </div>
      <Standing people={partner ? [partner, user] : [user]} />
    </Panel>
  );
}
