// One thing that waits for me, with its answer. The others are counted below it.
import type { ReactNode } from "react";
import { go, linksFor } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import type { Contact } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { firstName, listOf } from "../../lib/names";
import type { Ref, Request, Session } from "../../types";
import { Button, Buttons, Panel, Portrait, Refused, say, When } from "../../ui";
import { othersIn } from "./facts";

export type Question =
  | { is: "request"; key: string; halves: Request[] }
  | { is: "confirm" | "keep"; key: string; session: Session }
  | { is: "contact"; key: string; contact: Contact };

type Answer = {
  label: string;
  path: string;
  body?: unknown;
  said: string;
  then?: (a: never) => void;
};

function Ask(props: {
  title: string;
  who: Ref | undefined;
  children: ReactNode;
  answers: Answer[];
  more?: { label: string; href: string };
  answered: () => void;
}) {
  const { who, answers, more, answered } = props;
  const { busy, error, run } = useAction();
  return (
    <Panel tone="blossom" label="A question for you" className="home-ask">
      {who && <Portrait of={who} size="l" />}
      <div className="home-ask-words">
        <h2>{props.title}</h2>
        {props.children}
      </div>
      <div className="home-ask-answer">
        <Refused error={error} />
        <Buttons>
          {answers.map((one, i) => (
            <Button
              key={one.label}
              look={i ? "soft" : "main"}
              busy={busy}
              onClick={() =>
                void run(async () => {
                  const answer = await post(one.path, one.body);
                  say(one.said);
                  answered();
                  one.then?.(answer as never);
                })
              }
            >
              {one.label}
            </Button>
          ))}
        </Buttons>
        {more && (
          <a className="home-more" href={more.href}>
            {more.label}
          </a>
        )}
      </div>
    </Panel>
  );
}

export function QuestionField({
  ask,
  answered,
}: {
  ask: Question;
  answered: () => void;
}) {
  const space = useSpace();
  const links = useLinks();
  const { user } = useMe();
  const zone = user.time_zone;
  const me = space.my_membership_id;

  if (ask.is === "request") {
    const [one] = ask.halves;
    if (!one) return null;
    const name = firstName(one.sender.display_name);
    const iTeach = one.teacher_id === me;
    const title = one.swap_id
      ? `${name} suggests a swap`
      : one.kind === "together"
        ? `${name} wants to learn ${one.skill.name} with you`
        : iTeach
          ? `${name} would like you to teach ${one.skill.name}`
          : `${name} offers to teach you ${one.skill.name}`;
    const path = one.swap_id
      ? `${space.api}/swaps/${one.swap_id}`
      : `${space.api}/requests/${one.id}`;
    const message = ask.halves.find((half) => half.message)?.message;
    return (
      <Ask
        title={title}
        who={one.sender}
        answered={answered}
        answers={[
          {
            label: "Accept",
            path: `${path}/accept`,
            said: one.swap_id
              ? "Accepted. Both sessions are booked."
              : "Accepted. The session is booked.",
          },
          {
            label: "Decline",
            path: `${path}/decline`,
            said: `Declined. ${name} is told.`,
          },
        ]}
        more={{
          label: "Suggest another time",
          href: links.sessions({ show: "requests" }),
        }}
      >
        {message && <blockquote>{message}</blockquote>}
        {ask.halves.map((half) => (
          <p key={half.id} className="home-ask-when">
            {one.swap_id && (
              <span>
                {half.teacher_id === me ? "You teach" : "You learn"}{" "}
                {half.skill.name}
              </span>
            )}
            <When from={half.starts_at} to={half.ends_at} zone={zone} />
          </p>
        ))}
      </Ask>
    );
  }

  if (ask.is === "contact") {
    const { contact } = ask;
    const { skill, person, kind } = contact;
    const name = firstName(person.display_name);
    return (
      <Ask
        title={
          kind === "learn_from"
            ? `${name} would like to learn ${skill.name} from you`
            : kind === "teach"
              ? `${name} offers to teach you ${skill.name}`
              : `${name} wants to learn ${skill.name} with you`
        }
        who={person}
        answered={answered}
        answers={[
          {
            label: "Accept",
            path: `/contacts/${contact.id}/accept`,
            said: `Accepted. This page is only for you and ${name}.`,
            then: (made: Contact) =>
              made.space_id && go(linksFor(made.space_id).home),
          },
          {
            label: "Decline",
            path: `/contacts/${contact.id}/decline`,
            said: "Declined.",
          },
        ]}
        // Without a profile in discovery, the server gives the id of the contact instead.
        more={
          person.id === contact.id
            ? undefined
            : {
                label: `Look at what ${name} shows`,
                href: links.found(person.id),
              }
        }
      >
        <p>
          {name} is not in your communities. If you accept, the two of you get a
          private place to agree a time.
        </p>
        <p className="home-ask-when">
          Open until <When from={contact.expires_at} zone={zone} />
        </p>
      </Ask>
    );
  }

  const { session } = ask;
  const others = othersIn(session, me);
  const names = listOf(others.map((one) => firstName(one.display_name)));
  const path = `${space.api}/sessions/${session.id}`;
  if (ask.is === "keep")
    return (
      <Ask
        title={`Will you still teach ${session.skill.name}${names && ` to ${names}`}?`}
        who={others[0]}
        answered={answered}
        answers={[
          {
            label: "Keep it",
            path: `${path}/keep`,
            said: "Kept. The session stays as you agreed it.",
          },
        ]}
        more={{
          label: "Look at it, or cancel it",
          href: links.session(session.id),
        }}
      >
        <p>The other half of this swap was cancelled.</p>
        <p className="home-ask-when">
          <When from={session.starts_at} to={session.ends_at} zone={zone} />
        </p>
      </Ask>
    );
  return (
    <Ask
      title={`Did ${session.skill.name}${names && ` with ${names}`} take place?`}
      who={others[0]}
      answered={answered}
      answers={[
        {
          label: "Yes, it did",
          path: `${path}/reflections`,
          body: { happened: true, note: null, new_level: null },
          said: "Saved: it did take place.",
        },
        {
          label: "No",
          path: `${path}/reflections`,
          body: { happened: false, note: null, new_level: null },
          said: "Saved: it did not take place.",
        },
      ]}
      more={{
        label: session.i_teach
          ? "Answer with a note"
          : "Answer with a note or a new level",
        href: links.session(session.id),
      }}
    >
      <p className="home-ask-when">
        <When from={session.starts_at} to={session.ends_at} zone={zone} />
      </p>
      <p>
        You can answer until <When from={session.answer_by} zone={zone} />.
      </p>
    </Ask>
  );
}
