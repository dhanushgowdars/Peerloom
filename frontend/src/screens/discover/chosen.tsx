// One person, large, with what goes between you and them, and why.
import type { ReactNode } from "react";
import { useMe } from "../../app/session";
import { firstName } from "../../lib/names";
import type { Ref } from "../../types";
import { Icon, Portrait, Reasons } from "../../ui";
import { aheadWords, type Fit, givesOf, headline, languageOf, namesIn, timeWords } from "./fit";
import "./chosen.css";

/** Two people standing on the lower edge of a coloured panel, and what goes from whom to whom. */
export function Duo(props: { other: Ref; me: Ref; learns?: string; gives?: string; both?: string }) {
  const { other, me, learns, gives, both } = props;
  const name = firstName(other.display_name);
  return (
    <div className="discover-duo">
      <Portrait of={other} shape="bare" size="fill" />
      <div className="discover-duo-lines">
        {both && (
          <p className="is-both">
            <span className="unseen">You and {name} both learn </span>
            <b>
              <Icon name="together" size={18} /> {both}
            </b>
          </p>
        )}
        {learns && (
          <p className="is-in">
            <span className="unseen">From {name} to you: </span>
            <b>{learns}</b>
          </p>
        )}
        {gives && (
          <p className="is-out">
            <span className="unseen">From you to {name}: </span>
            <b>{gives}</b>
          </p>
        )}
      </div>
      <Portrait of={me} shape="bare" size="fill" />
    </div>
  );
}

export function FitDuo({ fit }: { fit: Fit }) {
  const { user } = useMe();
  if (fit.kind === "together") return <Duo other={fit.person} me={user} both={fit.wanted.name} />;
  if (fit.kind === "can_help") return <Duo other={fit.person} me={user} gives={fit.wanted.name} />;
  return (
    <Duo
      other={fit.person}
      me={user}
      learns={fit.taught.name}
      gives={givesOf(fit).length ? namesIn(givesOf(fit)) : undefined}
    />
  );
}

/** What can be said in one or two lines: when, and in which language if that is a limit. */
export function FitLines({ fit }: { fit: Fit }) {
  const time = timeWords(fit, 2);
  const language = languageOf(fit);
  const ahead = fit.ahead ? aheadWords(fit.ahead) : null;
  return (
    <div className="discover-lines-of">
      <p>
        <Icon name="clock" />
        <span>
          {time ? `${time}.` : "No time is known yet when you are both free."} {ahead && `${ahead}.`}
        </span>
      </p>
      {language && !language.good && language.long && (
        <p>
          <Icon name="languages" />
          <span>{language.long}</span>
        </p>
      )}
    </div>
  );
}

export function Chosen(props: { fit: Fit; zone: string; actions: ReactNode; below?: ReactNode }) {
  const { fit, zone } = props;
  const { person } = fit;
  // What stands in the panel already is not said again below it.
  const said = new Set(["teaches_skill", "related_skill", "both_learning"]);
  const reasons = fit.reasons.filter((one) => !said.has(one.code));
  return (
    <section className="discover-chosen" aria-label={person.display_name}>
      <div className="discover-field">
        <div className="discover-field-text" aria-live="polite">
          <h2>{headline(fit)}</h2>
          <FitLines fit={fit} />
        </div>
        <div className="discover-field-act">{props.actions}</div>
        <FitDuo fit={fit} />
      </div>
      {props.below}
      <div className="discover-why">
        <h3>Why {firstName(person.display_name)}</h3>
        <Reasons
          reasons={reasons}
          warnings={fit.warnings}
          name={person.display_name}
          zone={fit.rough ? undefined : zone}
          rough={fit.rough}
        />
      </div>
    </section>
  );
}
