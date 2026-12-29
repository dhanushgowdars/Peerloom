import { useMe } from "../../app/session";
import { type Place, useLinks } from "../../app/space";
import { useAll } from "../../lib/data";
import { namesOf } from "../../lib/names";
import type { Session } from "../../types";
import { DayBlock, Row, Rows, Section, Show, When } from "../../ui";

/** What took place, with who was there. */
export function Past({ space }: { space: Place }) {
  const { user } = useMe();
  const links = useLinks();
  const past = useAll<Session>(`${space.api}/sessions?when=past`);
  const words = (one: Session) => {
    const others = [one.teacher, ...one.learners].filter((who) => who.id !== space.my_membership_id);
    if (one.kind === "together") return `You learned ${one.skill.name} with ${namesOf(others)}`;
    if (one.i_teach) return `You taught ${one.skill.name} to ${namesOf(one.learners) || "nobody"}`;
    return `You learned ${one.skill.name} from ${one.teacher.display_name}`;
  };
  return (
    <Show of={past} small>
      {(sessions) => {
        const done = sessions.filter((one) => one.status === "completed");
        if (!done.length) return null;
        return (
          <Section title="Sessions that took place">
            <Rows>
              {done.map((one) => (
                <Row key={one.id} start={<DayBlock at={one.starts_at} zone={user.time_zone} />}>
                  <b>
                    <a href={links.session(one.id)}>{words(one)}</a>
                  </b>
                  <small>
                    <When from={one.starts_at} to={one.ends_at} zone={user.time_zone} />
                  </small>
                </Row>
              ))}
            </Rows>
          </Section>
        );
      }}
    </Show>
  );
}
