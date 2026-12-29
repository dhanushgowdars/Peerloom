// The people who fit: the first with what goes between you, the others as portraits.
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import { firstName } from "../../lib/names";
import type { Suggestion } from "../../types";
import {
  Exchange,
  fitTitle,
  LinkButton,
  Portrait,
  Reasons,
  When,
} from "../../ui";
import { askFor, nextShared, swapSkill } from "./facts";

/** One fact that helps to choose, in the order in which it helps. */
function fact(one: Suggestion) {
  const has = (code: string) =>
    one.reasons.find((reason) => reason.code === code);
  const swap = swapSkill(one);
  if (has("shared_time")) return "Free when you are";
  if (swap) return `Wants ${swap.name}`;
  if (has("serves_goal")) return "Fits your goal";
  if (has("same_level")) return "At your level";
  if (has("shared_language")) return "Speaks a language that you speak";
  return "No shared free time is known";
}

function Fit({ one, zone }: { one: Suggestion; zone: string }) {
  const { user } = useMe();
  const links = useLinks();
  const time = nextShared(one, zone);
  const name = firstName(one.person.display_name);
  const both = one.relationship === "together";
  const swap = swapSkill(one);
  return (
    <article className="home-fit">
      <Exchange
        other={one.person}
        me={user}
        myName="You"
        together={both ? one.wanted.name : undefined}
        learns={both ? undefined : one.taught.name}
        gives={both ? undefined : swap?.name}
      />
      <div>
        <h3>
          <a href={links.person(one.person.id)}>{fitTitle(one)}</a>
        </h3>
        <p className="soft">
          {time ? (
            <>
              You are both free{" "}
              <When
                from={time.from.toISOString()}
                to={time.to.toISOString()}
                zone={user.time_zone}
                short
              />
            </>
          ) : swap ? (
            `They would like to learn ${swap.name} from you`
          ) : (
            fact(one)
          )}
        </p>
      </div>
      <LinkButton look="soft" href={links.ask(one.person.id, askFor(one))}>
        Find a time with {name}
      </LinkButton>
    </article>
  );
}

export function People({ items, zone }: { items: Suggestion[]; zone: string }) {
  const links = useLinks();
  const [first, ...rest] = items;
  if (!first) return null;
  return (
    <div className={`home-people has-${Math.min(rest.length, 4)}`}>
      <Fit one={first} zone={zone} />
      {rest.length > 0 && (
        <ul>
          {rest.slice(0, 4).map((one) => (
            <li key={one.person.id}>
              <a href={links.person(one.person.id)}>
                <Portrait of={one.person} size="fill" />
                <b>{firstName(one.person.display_name)}</b>
                <span>
                  {one.relationship === "together" ? "Learns" : "Teaches"}{" "}
                  {one.taught.name}
                  {one.relationship === "together" && " too"}
                </span>
                <small>{fact(one)}</small>
              </a>
            </li>
          ))}
        </ul>
      )}
      {rest.length === 0 && (
        <Reasons
          reasons={first.reasons}
          warnings={first.warnings}
          name={first.person.display_name}
        />
      )}
    </div>
  );
}
