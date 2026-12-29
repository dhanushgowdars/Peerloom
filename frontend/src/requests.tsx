import { all, post } from "./api";
import { TimeFields } from "./asking";
import type { Request, Space } from "./types";
import { Act, Form, Show, useLoad, When } from "./ui";

/** A request alone, or both halves of a swap, which have one answer. */
function group(requests: Request[]): Request[][] {
  const groups = new Map<string, Request[]>();
  for (const request of requests) {
    const key = request.swap_id ?? request.id;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  return [...groups.values()];
}

export function RequestsPage({ space }: { space: Space }) {
  const list = useLoad(() => all<Request>(`/spaces/${space.id}/requests`), [space.id]);
  return (
    <Show of={list}>
      {(requests) => {
        const groups = group(requests);
        const mine = (one: Request[]) => one[0]?.sender.id === space.my_membership_id;
        const open = (one: Request[]) => one[0]?.status === "pending";
        const parts = [
          ["To answer", groups.filter((g) => open(g) && !mine(g)), "Nobody is waiting for you."],
          ["Sent, waiting for an answer", groups.filter((g) => open(g) && mine(g)), "None."],
          ["Earlier", groups.filter((g) => !open(g)), "None."],
        ] as const;
        return parts.map(([title, some, none]) => (
          <section key={title}>
            <h2>{title}</h2>
            {some.length ? (
              some.map((one) => (
                <RequestCard
                  key={one[0]?.id}
                  space={space}
                  halves={one}
                  mine={mine(one)}
                  reload={list.reload}
                />
              ))
            ) : (
              <p>{none}</p>
            )}
          </section>
        ));
      }}
    </Show>
  );
}

function RequestCard(props: {
  space: Space;
  halves: Request[];
  mine: boolean;
  reload: () => Promise<void>;
}) {
  const { space, halves, mine, reload } = props;
  const [first] = halves;
  if (!first) return null;
  const other = mine ? first.recipient : first.sender;
  const path = first.swap_id
    ? `/spaces/${space.id}/swaps/${first.swap_id}`
    : `/spaces/${space.id}/requests/${first.id}`;
  const answer = (verb: string) => async () => {
    try {
      await post(`${path}/${verb}`);
      if (verb === "accept") location.hash = `#/space/${space.id}/sessions`;
    } finally {
      await reload(); // It may have been settled elsewhere, or have expired.
    }
  };
  const message = halves.find((half) => half.message)?.message;
  const status = first.status === "pending" ? "waiting for an answer" : first.status;
  return (
    <article>
      <h3>
        {first.swap_id ? "Swap" : first.skill.name} with {other.display_name}: {status}
      </h3>
      <ul>
        {halves.map((half) => (
          <li key={half.id}>
            {half.teacher_id === space.my_membership_id
              ? `You teach ${half.skill.name}`
              : `You learn ${half.skill.name}`}
            , <When from={half.starts_at} to={half.ends_at} />
          </li>
        ))}
      </ul>
      {first.previous_id && <p>This answers an earlier request with another time.</p>}
      {message && <p>Message: {message}</p>}
      {first.status === "pending" && (
        <>
          <p>
            Ends without an answer on <When from={first.expires_at} />.
          </p>
          {mine ? (
            <Act act={answer("withdraw")}>Withdraw</Act>
          ) : (
            <>
              <Act act={answer("accept")}>Accept</Act>
              <Act act={answer("decline")}>Decline</Act>
              {!first.swap_id && (
                <details>
                  <summary>Suggest another time</summary>
                  <Form
                    label="Suggest this time"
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
                      Message (optional) <textarea name="message" maxLength={280} />
                    </label>
                  </Form>
                </details>
              )}
            </>
          )}
        </>
      )}
    </article>
  );
}
