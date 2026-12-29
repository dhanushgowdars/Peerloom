import { Icon } from "../../src/ui/icon";
import { DAYS } from "../../src/old/ui";
import type { Facts } from "../data";
import { first } from "../data";
import { Portrait } from "../portraits";

export const listOf = (words: string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

export const sharedText = (times: Facts["times"]) =>
  listOf(times.map((t) => `${DAYS[t.weekday]} ${t.start} to ${t.end}`));

/** The picture at the centre of the product: what goes from whom to whom. */
export function Exchange(props: {
  one: string;
  other: string;
  sample: boolean;
  /** What `one` learns from `other`. */
  learns: string;
  /** What `other` learns from `one`, if they can swap. */
  gives?: string;
  big?: boolean;
}) {
  const { one, other, learns, gives, sample } = props;
  return (
    <div className={props.big ? "exchange big" : "exchange"}>
      <figure>
        <Portrait name={other} set="people" sample={sample} />
        <figcaption>{first(other)}</figcaption>
      </figure>
      <div className="exchange-lines">
        <p className="to-right">
          <b>{learns}</b>
        </p>
        {gives && (
          <p className="to-left">
            <b>{gives}</b>
          </p>
        )}
      </div>
      <figure>
        <Portrait name={one} set="people" sample={sample} />
        <figcaption>{one}</figcaption>
      </figure>
    </div>
  );
}

/** The same facts as the API sends, in words. Never a score. */
export function Why({ of }: { of: Facts }) {
  const name = first(of.name);
  return (
    <ul className="why">
      <li>
        <Icon name={of.who.related ? "links" : "teach"} />
        <span>
          {of.who.related ? (
            <>
              Teaches <b>{of.who.taught.name}</b>, which is related to {of.who.wanted.name}
            </>
          ) : (
            <>
              Teaches <b>{of.who.taught.name}</b>
            </>
          )}
          {of.levels !== null && (
            <small>
              {of.levels} {of.levels === 1 ? "level" : "levels"} above you, by their own account
            </small>
          )}
        </span>
      </li>
      {of.goals.length > 0 && (
        <li>
          <Icon name="goal" />
          <span>
            Helps with your goal
            <small>{of.goals.join("; ")}</small>
          </span>
        </li>
      )}
      {of.swaps.length > 0 && (
        <li>
          <Icon name="swap" />
          <span>
            Wants to learn <b>{listOf(of.swaps.map((s) => s.name))}</b> from you
            <small>You could swap an hour for an hour</small>
          </span>
        </li>
      )}
      <li className={of.times.length ? undefined : "unknown"}>
        <Icon name="clock" />
        <span>
          {of.times.length ? "You are both free" : "No shared free time is known"}
          <small>
            {of.times.length ? sharedText(of.times) : `You can still suggest a time to ${name}`}
          </small>
        </span>
      </li>
    </ul>
  );
}
