import type { ReactNode } from "react";
import { countryName } from "../lib/names";
import { Icon, type IconName } from "./icon";
import "./tag.css";

/**
 * A short state, such as "Waiting" or "Swap".
 * plain, ink: a fact. open: asked, and not booked yet. cobalt: open to you. butter: now or shared. blossom: someone waits for you.
 * mint: done. danger: cancelled or refused.
 */
export function Badge(props: {
  children: ReactNode;
  tone?: "plain" | "open" | "ink" | "cobalt" | "butter" | "blossom" | "mint" | "danger";
  icon?: IconName;
}) {
  return (
    <span className={`ui-badge is-${props.tone ?? "plain"}`}>
      {props.icon && <Icon name={props.icon} size={15} />}
      {props.children}
    </span>
  );
}

const WAYS = {
  learn: { icon: "learn", says: "Learn" },
  teach: { icon: "teach", says: "Teach" },
  both: { icon: "together", says: "Learn together" },
} as const;

/**
 * A skill. `learn` comes to you and is cobalt, `teach` goes from you and is ink, and `both` is
 * learned together. Each also has a mark, because colour alone does not say it.
 */
export function SkillTag(props: {
  children: string;
  way?: keyof typeof WAYS;
  href?: string;
  /** Take it away, for lists that can be edited. */
  onRemove?: () => void;
}) {
  const { way, href, onRemove, children } = props;
  const inside = (
    <>
      {way && <Icon name={WAYS[way].icon} size={16} />}
      {way && <span className="unseen">{WAYS[way].says} </span>}
      {children}
    </>
  );
  const className = way ? `ui-skill is-${way}` : "ui-skill";
  if (href)
    return (
      <a className={className} href={href}>
        {inside}
      </a>
    );
  return (
    <span className={className}>
      {inside}
      {onRemove && (
        <button type="button" aria-label={`Remove ${children}`} onClick={onRemove}>
          <Icon name="close" size={16} />
        </button>
      )}
    </span>
  );
}

/** Where someone lives, in words and without a flag. */
export function Place({ city, country }: { city?: string | null; country?: string | null }) {
  const words = [city, country && countryName(country)].filter(Boolean).join(", ");
  if (!words) return null;
  return (
    <span className="ui-place">
      <Icon name="place" size={16} /> {words}
    </span>
  );
}
