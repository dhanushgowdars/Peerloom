// For guests only: the next useful step. Nobody is really there, so a guest can answer for them.
import type { ReactNode } from "react";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { firstName, listOf } from "../../lib/names";
import type { Ref, Request, Session, Suggestion } from "../../types";
import { Button, LinkButton, Portrait, Refused, say } from "../../ui";
import { askFor, isOver, othersIn } from "./facts";

function Step(props: {
  who?: Ref;
  title: string;
  text: string;
  action: ReactNode;
}) {
  return (
    <section className="home-guide" aria-label="Your next step in the demo">
      {props.who && <Portrait of={props.who} size="m" />}
      <p>
        <b>{props.title}</b>
        <span>{props.text}</span>
      </p>
      {props.action}
    </section>
  );
}

function LetAnswer({
  what,
  id,
  name,
}: {
  what: string;
  id: string;
  name: string;
}) {
  const { busy, error, run } = useAction();
  return (
    <div>
      <Button
        look="ink"
        busy={busy}
        onClick={() =>
          void run(async () => {
            await post("/demo/answer", { what, id });
            say(
              what === "session"
                ? `${name} confirmed it too.`
                : `${name} accepted.`,
            );
          })
        }
      >
        Demo: let {name} answer
      </Button>
      <Refused error={error} />
    </div>
  );
}

export function Guide(props: {
  requests: Request[];
  coming: Session[];
  past: Session[];
  best?: Suggestion;
}) {
  const { guest } = useMe();
  const space = useSpace();
  const links = useLinks();
  const me = space.my_membership_id;
  if (!guest) return null;
  const half = props.past.find(
    (one) =>
      one.status === "confirmed" && isOver(one) && one.my_reflection?.happened,
  );
  if (half) {
    const others = othersIn(half, me);
    const name = listOf(others.map((one) => firstName(one.display_name)));
    return (
      <Step
        who={others[0]}
        title={`You said that ${half.skill.name} took place`}
        text={`It counts when ${name} says so too.`}
        action={<LetAnswer what="session" id={half.id} name={name} />}
      />
    );
  }
  const sent = props.requests.find(
    (one) => one.status === "pending" && one.sender.id === me,
  );
  if (sent) {
    const name = firstName(sent.recipient.display_name);
    return (
      <Step
        who={sent.recipient}
        title={`${name} has your request about ${sent.skill.name}`}
        text="Everyone here is invented, so you decide when they answer."
        action={
          <LetAnswer
            what={sent.swap_id ? "swap" : "request"}
            id={sent.swap_id ?? sent.id}
            name={name}
          />
        }
      />
    );
  }
  const { best } = props;
  if (
    !best ||
    props.coming.some((one) =>
      othersIn(one, me).some((p) => p.id === best.person.id),
    )
  )
    return null;
  const name = firstName(best.person.display_name);
  return (
    <Step
      who={best.person}
      title={`Try this first: ask ${name} about ${best.taught.name}`}
      text={
        best.relationship === "together"
          ? "They want to learn it too. You choose a time, and they get your request."
          : "They teach it. You choose a time, and they get your request."
      }
      action={
        <LinkButton look="ink" href={links.ask(best.person.id, askFor(best))}>
          Find a time with {name}
        </LinkButton>
      }
    />
  );
}
