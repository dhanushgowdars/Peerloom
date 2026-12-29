// The top of a page about someone: their name, why you fit, and what you can do now.
import type { ReactNode } from "react";
import type { Ref } from "../../types";
import { Icon, type IconName, LinkButton, Portrait } from "../../ui";
import { FitDuo, FitLines } from "../discover/chosen";
import { type Fit, headline } from "../discover/fit";

export function Hero(props: {
  person: Ref;
  back: { href: string; label: string };
  /** Who they are here, in a few words. */
  role: ReactNode;
  fit?: Fit;
  /** Said when nothing connects you yet. */
  text?: ReactNode;
  duo?: ReactNode;
  mine?: boolean;
  children: ReactNode;
}) {
  const { person, fit } = props;
  return (
    <>
      <LinkButton look="text" icon="back" href={props.back.href}>
        {props.back.label}
      </LinkButton>
      <header className={props.mine ? "person-hero is-mine" : "person-hero"}>
        <div>
          <h1>{person.display_name}</h1>
          <p className="person-role">{props.role}</p>
          {fit ? (
            <>
              <h2>{headline(fit)}</h2>
              <FitLines fit={fit} />
            </>
          ) : (
            props.text && <p className="person-text">{props.text}</p>
          )}
          <div className="person-act">{props.children}</div>
        </div>
        {props.duo ??
          (fit ? (
            <FitDuo fit={fit} />
          ) : (
            <div className="person-alone">
              <Portrait of={person} shape="bare" size="fill" />
            </div>
          ))}
      </header>
    </>
  );
}

/** Facts in pairs. What is not known is left out by the caller. */
export function Facts({ items }: { items: [IconName, string, ReactNode][] }) {
  return (
    <dl className="person-facts">
      {items.map(([icon, name, value]) => (
        <div key={name}>
          <Icon name={icon} />
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
