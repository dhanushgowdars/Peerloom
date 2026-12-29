import { LEVELS } from "../lib/names";
import { Icon } from "./icon";
import "./level.css";

/** Four bars and the word. Always by someone's own account, never measured. */
export function LevelMeter(props: { level: number; target?: number | null; hideWord?: boolean }) {
  const { level, target } = props;
  const aim = target != null && target > level ? target : undefined;
  return (
    <span className="ui-level">
      <svg viewBox="0 0 38 22" width="38" height="22" aria-hidden="true">
        {LEVELS.map((name, i) => (
          <rect
            key={name}
            x={i * 10}
            y={16 - i * 5}
            width="8"
            height={6 + i * 5}
            rx="2.5"
            className={i <= level ? "is-on" : aim !== undefined && i <= aim ? "is-aim" : undefined}
          />
        ))}
      </svg>
      <span className={props.hideWord ? "unseen" : undefined}>
        {LEVELS[level]}
        {aim !== undefined && <span className="soft">, aims for {LEVELS[aim]}</span>}
      </span>
    </span>
  );
}

/**
 * The same four levels as a path, large enough to show where someone is and wants to be.
 * With `other`, it compares two people.
 */
export function LevelPath(props: {
  /** For screen readers, for example the name of the skill. */
  label: string;
  level: number;
  target?: number | null;
  other?: { name: string; level: number };
}) {
  const { level, target, other } = props;
  const state = (i: number) => {
    if (i === level) return "is-now";
    if (other?.level === i) return "is-other";
    if (i < level) return "is-done";
    if (target == null || i > target) return undefined;
    return i === target ? "is-aim" : "is-way";
  };
  return (
    <ol className="ui-path" aria-label={props.label}>
      {LEVELS.map((name, i) => (
        <li key={name} className={state(i)}>
          {name}
          {i === level && <small>You are here</small>}
          {i === target && target > level && (
            <small>
              <Icon name="goal" size={16} /> Your aim
            </small>
          )}
          {other?.level === i && <small>{other.name}</small>}
        </li>
      ))}
    </ol>
  );
}
