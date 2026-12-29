import { go } from "../../app/routes";
import { useMe } from "../../app/session";
import { type Place, useLinks } from "../../app/space";
import { useAction } from "../../lib/action";
import { post, withQuery } from "../../lib/api";
import { useData } from "../../lib/data";
import { count } from "../../lib/names";
import type { OpenSession } from "../../types";
import { Button, DayBlock, Refused, Row, Rows, say, Section, Show, When } from "../../ui";

/** Sessions that are agreed already, and still have room. */
export function OpenSeats({ space, skill }: { space: Place; skill: string }) {
  const open = useData<{ items: OpenSession[] }>(
    withQuery(`${space.api}/sessions/open`, { skill_id: skill }),
  );
  return (
    <Section title="Sessions with a free seat">
      <Show of={open} small>
        {({ items }) =>
          items.length ? (
            <Rows>
              {items.map((session) => (
                <Seat key={session.id} space={space} session={session} />
              ))}
            </Rows>
          ) : (
            <p className="soft">
              None now. A teacher can open more seats in a session that is already agreed.
            </p>
          )
        }
      </Show>
    </Section>
  );
}

function Seat({ space, session }: { space: Place; session: OpenSession }) {
  const { user } = useMe();
  const links = useLinks();
  const { busy, error, run } = useAction();
  const take = async () => {
    if (await run(() => post(`${space.api}/sessions/${session.id}/seats`))) {
      say("Seat taken.");
      go(links.session(session.id));
    }
  };
  return (
    <Row
      start={<DayBlock at={session.starts_at} zone={user.time_zone} />}
      end={
        <Button look="soft" busy={busy} onClick={() => void take()}>
          Take a seat<span className="unseen"> in {session.skill.name}</span>
        </Button>
      }
    >
      <b>
        {session.skill.name} with {session.teacher.display_name}
      </b>
      <small>
        <When from={session.starts_at} to={session.ends_at} zone={user.time_zone} />,{" "}
        {count(session.seats_free, "seat")} free
      </small>
      <Refused error={error} />
    </Row>
  );
}
