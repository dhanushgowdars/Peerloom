import { go } from "../../app/routes";
import { useLinks, useSpace } from "../../app/space";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { firstName } from "../../lib/names";
import type { Replacement } from "../../types";
import {
  Badge,
  Button,
  EmptyState,
  LinkButton,
  Portrait,
  Reasons,
  Refused,
  say,
  Section,
  Show,
  When,
} from "../../ui";
import type { Part } from "./use";

type Item = Replacement & { relationship?: "mentor" | "together" };

/** Other ways to learn the same thing, for someone whose session was cancelled. */
export function Replacements({ part }: { part: Part }) {
  const { session, path, zone } = part;
  const links = useLinks();
  const found = useData<{ items: Item[] }>(`${path}/replacements`);
  // Whoever cancelled it is not offered anything.
  if (found.error?.code === "not_affected") return null;
  return (
    <Section title={`Other ways to learn ${session.skill.name}`}>
      <Show of={found} small>
        {({ items }) =>
          items.length ? (
            <ul className="instead">
              {items.map((item) => (
                <Way key={`${item.kind}${item.person.id}${item.session_id}`} {...{ item, part }} />
              ))}
            </ul>
          ) : (
            <EmptyState
              small
              title="Nobody else fits at the moment"
              action={
                <LinkButton look="soft" href={links.discover({ skill: session.skill.id })}>
                  Look for someone
                </LinkButton>
              }
            >
              People change what they offer and when they are free, so look again later.
            </EmptyState>
          )
        }
      </Show>
      <p className="unseen">
        The cancelled time was <When from={session.starts_at} zone={zone} />.
      </p>
    </Section>
  );
}

function Way({ item, part }: { item: Item; part: Part }) {
  const { session, zone } = part;
  const space = useSpace();
  const links = useLinks();
  const { busy, error, run } = useAction();
  const name = firstName(item.person.display_name);
  return (
    <li>
      <a href={links.person(item.person.id)}>
        <span className="unseen">{item.person.display_name}</span>
        <Portrait of={item.person} size="l" />
      </a>
      <div>
        <h3>
          {item.relationship === "together" ? `Learn it together with ${item.person.display_name}` : `With ${item.person.display_name}`}
        </h3>
        <p className="instead-when">
          <When from={item.starts_at} to={item.ends_at} zone={zone} />{" "}
          <Badge tone={item.time_changes ? "plain" : "butter"}>
            {item.time_changes ? "Another time" : "The same time"}
          </Badge>
        </p>
        <Reasons reasons={item.reasons.filter((one) => one.code !== "shared_time")} name={name} max={2} />
        <Refused error={error} />
      </div>
      {item.session_id ? (
        <Button
          busy={busy}
          onClick={async () => {
            if (await run(() => post(`${space.api}/sessions/${item.session_id}/seats`))) {
              say("Seat taken.");
              go(links.session(item.session_id!));
            }
          }}
        >
          Take a free seat
        </Button>
      ) : (
        <LinkButton
          href={links.ask(item.person.id, {
            skill: session.skill.id,
            kind: item.relationship === "together" ? "together" : "teach",
            start: item.starts_at,
          })}
        >
          Ask {name}
        </LinkButton>
      )}
    </li>
  );
}
