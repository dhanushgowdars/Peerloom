import { useState } from "react";
import { all, post } from "./api";
import { TimeFields } from "./asking";
import type { AskStatus, Request, Space } from "./types";
import { Act, Empty, Form, PageHead, say, Show, useLoad, When } from "./ui";
import { PersonSwatch, Thread, type ThreadState } from "./weave";

/** A request alone, or both halves of a swap, which have one answer. */
export function group(requests: Request[]): Request[][] {
  const groups = new Map<string, Request[]>();
  for (const request of requests) {
    const key = request.swap_id ?? request.id;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  return [...groups.values()];
}

export const answerPath = (space: Space, one: Request) =>
  one.swap_id
    ? `/spaces/${space.id}/swaps/${one.swap_id}`
    : `/spaces/${space.id}/requests/${one.id}`;

const THREADS: Record<AskStatus, ThreadState> = {
  pending: "requested",
  accepted: "confirmed",
  declined: "cancelled",
  withdrawn: "cancelled",
  expired: "loose",
};
const WORDS: Record<AskStatus, string> = {
  pending: "waiting for an answer",
  accepted: "accepted",
  declined: "declined",
  withdrawn: "withdrawn",
  expired: "ended without an answer",
};

export function RequestsPage({ space }: { space: Space }) {
  const list = useLoad(() => all<Request>(`/spaces/${space.id}/requests`), [space.id]);
  const mine = (one: Request[]) => one[0]?.sender.id === space.my_membership_id;
  const open = (one: Request[]) => one[0]?.status === "pending";
  return (
    <>
      <PageHead title="Requests" />
      <Show of={list}>
        {(requests) => {
          const groups = group(requests);
          const answer = groups.filter((one) => open(one) && !mine(one));
          const sent = groups.filter((one) => open(one) && mine(one));
          const earlier = groups.filter((one) => !open(one));
          const cards = (some: Request[][]) => (
            <div className="request-list">
              {some.map((one) => (
                <RequestCard
                  key={one[0]?.id}
                  space={space}
                  halves={one}
                  mine={mine(one)}
                  reload={list.reload}
                />
              ))}
            </div>
          );
          return (
            <>
              <section>
                <h2>To answer</h2>
                {answer.length ? (
                  cards(answer)
                ) : (
                  <Empty title="Nobody is waiting for you.">
                    <p>When someone asks you to teach, or proposes a swap, it appears here.</p>
                  </Empty>
                )}
              </section>
              <section>
                <h2>Sent, waiting for an answer</h2>
                {sent.length ? (
                  cards(sent)
                ) : (
                  <Empty title="You are not waiting for anyone.">
                    <a href={`#/space/${space.id}/find`}>Find someone to ask</a>
                  </Empty>
                )}
              </section>
              {earlier.length > 0 && (
                <section>
                  <h2>Earlier</h2>
                  {cards(earlier)}
                </section>
              )}
            </>
          );
        }}
      </Show>
    </>
  );
}

function RequestCard(props: {
  space: Space;
  halves: Request[];
  mine: boolean;
  reload: () => Promise<void>;
}) {
  const { space, halves, mine, reload } = props;
  const [another, setAnother] = useState(false);
  const [first] = halves;
  if (!first) return null;
  const other = mine ? first.recipient : first.sender;
  const path = answerPath(space, first);
  const answer = (verb: string, said: string) => async () => {
    try {
      await post(`${path}/${verb}`);
      say(said);
      if (verb === "accept") location.hash = `#/space/${space.id}/sessions`;
    } finally {
      await reload(); // It may have been settled elsewhere, or have expired.
    }
  };
  const message = halves.find((half) => half.message)?.message;
  const pending = first.status === "pending";
  return (
    <article className={`request${pending ? (mine ? "" : " to-answer") : " settled"}`}>
      <PersonSwatch person={other} size={pending ? 48 : 36} />
      <div className="request-main">
        <h3>
          {first.swap_id ? "Swap" : first.skill.name} with {other.display_name}
          <span className="unseen">: {WORDS[first.status]}</span>
        </h3>
        <p className="status" aria-hidden="true">
          <Thread state={THREADS[first.status]} />{" "}
          {WORDS[first.status][0]?.toUpperCase() + WORDS[first.status].slice(1)}
        </p>
        <ul className="halves">
          {halves.map((half) => {
            const teach = half.teacher_id === space.my_membership_id;
            return (
              <li key={half.id}>
                <span className={`tag ${teach ? "offer" : "want"}`}>
                  {teach ? `You teach ${half.skill.name}` : `You learn ${half.skill.name}`}
                </span>{" "}
                <When from={half.starts_at} to={half.ends_at} />
              </li>
            );
          })}
        </ul>
        {message && <blockquote>{message}</blockquote>}
        {first.previous_id && (
          <p className="soft">This answers an earlier request with another time.</p>
        )}
        {pending && (
          <>
            <p className="soft small-text">
              Ends without an answer on <When from={first.expires_at} />.
            </p>
            <div className="actions">
              {mine ? (
                <Act act={answer("withdraw", "Request withdrawn.")}>Withdraw</Act>
              ) : (
                <>
                  <Act
                    kind="main"
                    act={answer("accept", first.swap_id ? "Swap agreed." : "Session agreed.")}
                  >
                    Accept
                  </Act>
                  {!first.swap_id && (
                    <button
                      type="button"
                      className="btn quiet"
                      aria-expanded={another}
                      onClick={() => setAnother(!another)}
                    >
                      Suggest another time
                    </button>
                  )}
                  <Act kind="text" act={answer("decline", "Request declined.")}>
                    Decline
                  </Act>
                </>
              )}
            </div>
            {another && (
              <div className="unfold">
                <Form
                  label="Suggest this time"
                  done="Another time suggested."
                  submit={async (v) => {
                    await post(`${path}/counter`, {
                      starts_at: v.moment("start"),
                      minutes: v.number("minutes"),
                      message: v.optional("message"),
                    });
                    await reload();
                  }}
                >
                  <TimeFields label="Another time" />
                  <label>
                    Message (optional)
                    <small>Only {other.display_name} can read it.</small>
                    <textarea name="message" maxLength={280} />
                  </label>
                </Form>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
}
