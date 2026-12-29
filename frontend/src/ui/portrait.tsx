import type { ReactNode } from "react";
import { initials } from "../lib/names";
import "./portrait.css";

/** Anyone with a name: a Ref, a User, or an invented person on the public page. */
export type Who = { display_name: string; portrait?: string | null };

const DRAWINGS = /^peeps-(0[1-9]|1\d|2[0-4])$/;

/** One of four grounds, so that a person keeps the same colour on every page. */
export function groundOf(name: string): 0 | 1 | 2 | 3 {
  let sum = 14;
  for (const letter of name) sum = (sum * 33 + letter.charCodeAt(0)) % 9973;
  return (sum % 4) as 0 | 1 | 2 | 3;
}

/**
 * A person, as the drawing that they chose or as their initials. Initials are not a lesser
 * portrait: they are as large and as colourful. Put the name beside it, because two people can
 * have the same drawing. It is hidden from screen readers for the same reason.
 *
 * s 40, m 52, l 88, xl 116, fill: as wide as its place, 4 to 5.
 * `bare` is without a ground, for a person who stands on a coloured panel.
 */
export function Portrait(props: {
  of: Who;
  size?: "s" | "m" | "l" | "xl" | "fill";
  shape?: "soft" | "round" | "bare";
  className?: string;
}) {
  const { of, size = "m", shape = "soft", className = "" } = props;
  const drawing = of.portrait && DRAWINGS.test(of.portrait) ? of.portrait : undefined;
  const has = drawing ? "has-drawing" : "has-initials";
  return (
    <span
      aria-hidden="true"
      className={`ui-portrait is-${size} is-${shape} ground-${groundOf(of.display_name)} ${has} ${className}`}
    >
      {drawing ? (
        <img src={`/portraits/${drawing}.svg`} alt="" width={200} height={200} loading="lazy" />
      ) : (
        <svg viewBox="0 0 100 100">
          <text x="50" y="50" dy="0.36em" textAnchor="middle">
            {initials(of.display_name)}
          </text>
        </svg>
      )}
    </span>
  );
}

/** A person in a row or a sentence. With `href` the whole chip is the link. */
export function PersonChip(props: {
  of: Who;
  /** A second line, such as "Teaches Figma" */
  text?: ReactNode;
  href?: string;
  size?: "s" | "m" | "l";
}) {
  const { of, text, href, size = "m" } = props;
  const inside = (
    <>
      <Portrait of={of} size={size} />
      <span>
        <b>{of.display_name}</b> {text && <small>{text}</small>}
      </span>
    </>
  );
  return href ? (
    <a className="ui-person" href={href}>
      {inside}
    </a>
  ) : (
    <span className="ui-person">{inside}</span>
  );
}

/** Several people, overlapping. Screen readers hear every name. */
export function Crowd({ people, max = 4 }: { people: Who[]; max?: number }) {
  const more = people.length - max;
  return (
    <span className="ui-crowd">
      <span className="unseen">{people.map((one) => one.display_name).join(", ")}</span>
      {people.slice(0, max).map((one, i) => (
        <Portrait key={`${one.display_name}${i}`} of={one} size="s" shape="round" />
      ))}
      {more > 0 && (
        <span className="ui-crowd-more" aria-hidden="true">
          +{more}
        </span>
      )}
    </span>
  );
}
