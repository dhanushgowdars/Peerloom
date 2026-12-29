import { useMe } from "../../app/session";
import { type Place, useLinks } from "../../app/space";
import { useAll } from "../../lib/data";
import { firstName } from "../../lib/names";
import type { Request, Session } from "../../types";
import { Badge, DayBlock, Row, Rows, Section, Show, When } from "../../ui";

const STATE: Record<string, string> = {
  confirmed: "Agreed",
  completed: "Took place",
  cancelled: "Cancelled",
  not_held: "Did not take place",
  unconfirmed: "Not confirmed",
};

function doing(session: Session, id: string, name: string) {
  const { skill, teacher } = session;
  if (session.kind === "together") return `You learn ${skill.name} together`;
  if (session.i_teach) return `You teach ${name} ${skill.name}`;
  if (teacher.id === id) return `${name} teaches you ${skill.name}`;
  return `You both learn ${skill.name} from ${teacher.display_name}`;
}

/** What is waiting between us, what is coming, and what was. */
export function History({ space, id, name }: { space: Place; id: string; name: string }) {
  const { user } = useMe();
  const links = useLinks();
  const first = firstName(name);
  const requests = useAll<Request>(`${space.api}/requests?box=all`);
  const coming = useAll<Session>(`${space.api}/sessions?when=upcoming`);
  const past = useAll<Session>(`${space.api}/sessions?when=past`);
  const zone = user.time_zone;
  const open = (requests.data ?? []).filter(
    (one) => one.status === "pending" && [one.sender.id, one.recipient.id].includes(id),
  );
  const withThem = (one: Session) =>
    one.teacher.id === id || one.learners.some((who) => who.id === id);
  return (
    <Section title={`You and ${first}`}>
      <Show of={coming} small>
        {(next) => (
          <Show of={past} small>
            {(before) => {
              const all = [...next, ...before].filter(withThem);
              if (!all.length && !open.length)
                return <p className="soft">You have not agreed on anything with {first} yet.</p>;
              return (
                <Rows>
                  {open.map((one) => (
                    <Row
                      key={one.id}
                      start={<DayBlock at={one.starts_at} zone={zone} />}
                      end={<Badge tone="butter">Waiting</Badge>}
                    >
                      <b>
                        <a href={links.sessions({ show: "requests" })}>
                          {one.sender.id === id ? `${first} asked you` : `You asked ${first}`}:{" "}
                          {one.skill.name}
                        </a>
                      </b>
                      <small>
                        <When from={one.starts_at} to={one.ends_at} zone={zone} />
                      </small>
                    </Row>
                  ))}
                  {all.map((one) => (
                    <Row
                      key={one.id}
                      start={<DayBlock at={one.starts_at} zone={zone} />}
                      end={
                        <Badge tone={one.status === "confirmed" ? "mint" : "plain"}>
                          {STATE[one.status] ?? one.status}
                        </Badge>
                      }
                    >
                      <b>
                        <a href={links.session(one.id)}>{doing(one, id, first)}</a>
                      </b>
                      <small>
                        <When from={one.starts_at} to={one.ends_at} zone={zone} />
                      </small>
                    </Row>
                  ))}
                </Rows>
              );
            }}
          </Show>
        )}
      </Show>
    </Section>
  );
}
