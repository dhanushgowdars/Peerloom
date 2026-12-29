// What is looked for: where, which kind of partner, and which skill. All of it is in the address.
import type { ReactNode } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { count } from "../../lib/names";
import { Button, Popover, Segmented, useMedia } from "../../ui";
import { useView } from "./explorer";

export type Kind = "any" | "mentor" | "together" | "exchange" | "can_help";
const KINDS: { value: Kind; label: string }[] = [
  { value: "any", label: "Everyone" },
  { value: "mentor", label: "Can teach me" },
  { value: "together", label: "Learn together" },
  { value: "exchange", label: "Skill exchange" },
];

export function useKind(): Kind {
  const asked = useRoute().query.get("kind");
  const all: string[] = ["mentor", "together", "exchange", "can_help"];
  return asked && all.includes(asked) ? (asked as Kind) : "any";
}

/** A change of the choices also forgets who was chosen, because they may be gone. */
export const choose = (values: Record<string, string | null | undefined>) =>
  setQuery({ who: null, page: null, ...values });

export function Choices(props: {
  /** The community has no answer for "people I can teach". */
  beyond?: boolean;
  /** The fields for a skill, a language and a place. */
  children: ReactNode;
  /** How many of those fields are in use. */
  used: number;
  noView?: boolean;
}) {
  const wide = useMedia("(width >= 1080px)");
  const kind = useKind();
  const view = useView();
  const kinds = props.beyond ? [...KINDS, { value: "can_help" as const, label: "I can teach" }] : KINDS;
  const partner = (
    <Segmented
      label="Kind of partner"
      value={kind}
      options={kinds}
      onChange={(next) => choose({ kind: next === "any" ? null : next })}
    />
  );
  const used = props.used + (kind === "any" ? 0 : 1);
  const look = !props.noView && (
    <Segmented
      label="Show people as"
      value={view}
      options={[
        { value: "picture", label: "Graph" },
        { value: "table", label: wide ? "Table" : "List" },
      ]}
      onChange={(next) => setQuery({ view: next === "table" ? "table" : null })}
    />
  );
  if (!wide)
    return (
      <div className="discover-choices">
        <Popover
          title="Who are you looking for?"
          trigger={
            <Button look="soft" icon="filter">
              {used ? count(used, "filter") : "Filters"}
            </Button>
          }
        >
          {(close) => (
            <div className="discover-filters">
              <fieldset className="discover-kinds">
                <legend className="ui-label">Kind of partner</legend>
                {kinds.map((one) => (
                  <label key={one.value}>
                    <input
                      type="radio"
                      name="kind"
                      checked={kind === one.value}
                      onChange={() => choose({ kind: one.value === "any" ? null : one.value })}
                    />
                    {one.label}
                  </label>
                ))}
              </fieldset>
              {props.children}
              <Button wide onClick={close}>
                Show people
              </Button>
            </div>
          )}
        </Popover>
        {look}
      </div>
    );
  return (
    <div className={props.beyond ? "discover-choices is-beyond" : "discover-choices"}>
      {partner}
      <div className="discover-fields">{props.children}</div>
      {look}
    </div>
  );
}
