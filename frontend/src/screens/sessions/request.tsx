import { useState } from "react";
import { go } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import type { About } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { firstName } from "../../lib/names";
import type { AskStatus, Ref, Request, Session } from "../../types";
import { Badge, Button, type IconName, Portrait, Refused, say, SkillTag, When } from "../../ui";
import { BothTimes, Moment } from "../ask/both";
import { Counter } from "./counter";
import { StateMark } from "./state";
import { REQUESTED, sentenceOf } from "./words";

/** A request or a swap that waits for an answer, with everything that can be done about it. */
export function Asked({ halves, big }: { halves: Request[]; big?: boolean }) {
  const space = useSpace();
  const links = useLinks();
  const { user, guest } = useMe();
  const { busy, error, run } = useAction();
  const [doing, setDoing] = useState("");
  const [another, setAnother] = useState(false);
  const me = space.my_membership_id;
  const one = halves[0]!;
  const mine = one.sender.id === me;
  const other = mine ? one.recipient : one.sender;
  const name = firstName(other.display_name);
  const about = useData<Ref & { about?: About | null }>(`${space.api}/members/${other.id}`);
  const path = one.swap_id
    ? `${space.api}/swaps/${one.swap_id}`
    : `${space.api}/requests/${one.id}`;
  const message = halves.find((half) => half.message)?.message;
  const answer = (verb: "accept" | "decline" | "withdraw", said: string) => async () => {
    setDoing(verb);
    let made: Session | undefined;
    const done = await run(async () => {
      made = await post<Session>(`${path}/${verb}`);
    });
    if (!done) return;
    say(said);
    if (verb === "accept") go(one.swap_id || !made?.id ? links.sessions() : links.session(made.id));
  };
  const demo = async () => {
    setDoing("demo");
    const what = one.swap_id ? "swap" : "request";
    if (await run(() => post("/demo/answer", { what, id: one.swap_id ?? one.id })))
      say(`${name} said yes.`);
  };
  const Title = big ? "h2" : "h3";
  return (
    <article className={big ? "asked is-big" : "asked"}>
      <a href={links.person(other.id)} className="asked-who">
        <span className="unseen">{other.display_name}</span>
        <Portrait of={other} size="fill" shape={big ? "bare" : "soft"} />
      </a>
      <div className="asked-words">
        <Title>{sentenceOf(halves, me)}</Title>
        <p className="asked-state">
          <StateMark state={REQUESTED} /> {mine ? `Waiting for ${name}` : "Waiting for you"}
        </p>
        {message && <blockquote>{message}</blockquote>}
        <div className="asked-times">
          {halves.map((half) => (
            <div key={half.id}>
              {one.swap_id && (
                <SkillTag way={half.teacher_id === me ? "teach" : "learn"}>
                  {half.skill.name}
                </SkillTag>
              )}
              <BothTimes
                from={half.starts_at}
                to={half.ends_at}
                zone={user.time_zone}
                other={about.data && { name, zone: about.data.about?.time_zone }}
              />
            </div>
          ))}
        </div>
        {!space.ended && (
          <div className="ui-buttons">
            {mine ? (
              <>
                {guest && (
                  <Button busy={busy && doing === "demo"} onClick={() => void demo()}>
                    Demo: let {name} answer
                  </Button>
                )}
                <Button
                  look="soft"
                  busy={busy && doing === "withdraw"}
                  onClick={() => void answer("withdraw", "Withdrawn.")()}
                >
                  Withdraw
                </Button>
              </>
            ) : (
              <>
                <Button
                  busy={busy && doing === "accept"}
                  onClick={() =>
                    void answer(
                      "accept",
                      one.swap_id ? "Accepted. Both sessions are booked." : "Accepted. It is booked.",
                    )()
                  }
                >
                  Accept
                </Button>
                {!one.swap_id && (
                  <Button look="soft" onClick={() => setAnother(true)}>
                    Suggest another time
                  </Button>
                )}
                <Button
                  look="text"
                  busy={busy && doing === "decline"}
                  onClick={() => void answer("decline", "Declined.")()}
                >
                  Decline
                </Button>
              </>
            )}
          </div>
        )}
        <Refused error={error} />
        <p className="asked-end">
          {mine ? `${name} can answer` : "You can answer"} until{" "}
          <Moment at={one.expires_at} zone={user.time_zone} />. After that the request ends.
        </p>
      </div>
      {!mine && !one.swap_id && (
        <Counter
          request={one}
          other={about.data ?? other}
          open={another}
          onClose={() => setAnother(false)}
        />
      )}
    </article>
  );
}

const ENDED: Record<Exclude<AskStatus, "pending">, [string, "mint" | "plain", IconName]> = {
  accepted: ["Accepted", "mint", "check"],
  declined: ["Declined", "plain", "close"],
  withdrawn: ["Withdrawn", "plain", "undo"],
  expired: ["Ended without an answer", "plain", "clock"],
};

/** A request that was answered, or is over. */
export function Settled({ halves }: { halves: Request[] }) {
  const space = useSpace();
  const { user } = useMe();
  const one = halves[0]!;
  const me = space.my_membership_id;
  const other = one.sender.id === me ? one.recipient : one.sender;
  if (one.status === "pending") return null;
  // A request that was answered with another time is stored as declined.
  const [word, tone, icon] = ENDED[one.status];
  return (
    <li className="past-row">
      <Portrait of={other} size="m" />
      <div>
        <h3>{sentenceOf(halves, me)}</h3>
        {halves.map((half) => (
          <p key={half.id} className="soft">
            {one.swap_id && `${half.skill.name}: `}
            <When from={half.starts_at} to={half.ends_at} zone={user.time_zone} />
          </p>
        ))}
      </div>
      <Badge tone={tone} icon={icon}>
        {word}
      </Badge>
    </li>
  );
}
