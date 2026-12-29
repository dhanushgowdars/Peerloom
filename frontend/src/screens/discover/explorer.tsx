// People who fit, as a picture or as a table, beside the one who is chosen.
import { type ReactNode, useEffect, useState } from "react";
import { useMe } from "../../app/session";
import { setQuery, useRoute } from "../../app/routes";
import { count, listOf } from "../../lib/names";
import type { SkillRef } from "../../types";
import { Button, Icon, Sheet, useMedia } from "../../ui";
import { Chosen } from "./chosen";
import { type Fit, factOf, givesOf, type Held, headline, kindOf } from "./fit";
import { Flower, type Petal, roomFor, type Standing, Strip } from "./flower";
import { FitTable } from "./table";

/** More would cover one another. Everyone else is in the table. */
const MOST = 10;

type Placed = Standing & { fit: Fit };

function standing(fit: Fit): Placed {
  const free = Boolean(factOf(fit, "shared_time"));
  const swaps = fit.kind === "mentor" && givesOf(fit).length > 0;
  return {
    key: fit.key,
    fit,
    person: fit.person,
    back: swaps ? `teach ${givesOf(fit)[0]!.id}` : undefined,
    marks: [
      ...(swaps ? [{ icon: "swap", tone: "paper" } as const] : []),
      ...(free ? [{ icon: "clock", tone: "butter" } as const] : []),
    ],
    says: [
      `${kindOf(fit).short.toLowerCase()}, ${fit.taught.name}`,
      free && "free when you are",
      swaps && `wants to learn ${givesOf(fit)[0]!.name} from you`,
    ]
      .filter(Boolean)
      .join(", "),
  };
}

type Way = Petal<Placed>["way"];
const WAYS: Record<Fit["kind"], Way> = { mentor: "learn", together: "both", can_help: "teach" };

/** A petal for each skill and kind, in the order of the server. */
function petalsOf(fits: Fit[], missing: SkillRef[], chosen?: string): [Petal<Placed>[], number] {
  const petals = new Map<string, Petal<Placed>>();
  const add = (skill: SkillRef, way: Way, note?: string) => {
    const key = `${way} ${skill.id}`;
    const petal = petals.get(key) ?? { key, name: skill.name, way, note, people: [] };
    petals.set(key, petal);
    return petal;
  };
  const skillOf = (fit: Fit): [SkillRef, Way] => [fit.wanted, WAYS[fit.kind]];
  const groups = new Set(fits.map((fit) => `${WAYS[fit.kind]} ${fit.wanted.id}`));
  const extra = Math.min(2, new Set(fits.flatMap(givesOf).map((one) => one.id)).size);
  const most = Math.max(5, 6 - extra);
  const room = roomFor(Math.min(groups.size, most) + extra + Math.min(missing.length, 1));
  let shown = 0;
  const inside: Fit[] = [];
  for (const fit of fits) {
    const [skill, way] = skillOf(fit);
    if (shown >= Math.min(room, MOST)) break;
    if (!petals.has(`${way} ${skill.id}`) && petals.size >= most) continue;
    add(skill, way);
    inside.push(fit);
    shown++;
  }
  const picked = fits.find((fit) => fit.key === chosen);
  if (picked && !inside.includes(picked)) {
    const [skill, way] = skillOf(picked);
    if (petals.has(`${way} ${skill.id}`)) inside[inside.length - 1] = picked;
  }
  for (const fit of inside) add(...skillOf(fit)).people.push(standing(fit));
  let given = 0;
  for (const skill of inside.flatMap(givesOf)) {
    if (petals.has(`teach ${skill.id}`) || given >= extra) continue;
    add(skill, "teach");
    given++;
  }
  for (const skill of missing.slice(0, 1))
    if (petals.size < 6) add(skill, "learn", "Nobody yet");
  return [[...petals.values()].filter((one) => one.people.length || one.way === "teach" || one.note), inside.length];
}

/**
 * The choices stay in one place while people are read, are found or are not, so that nothing that
 * is open closes and the focus is not lost.
 */
export const Frame = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <div className="discover-explorer">
    {head && <div className="discover-top">{head}</div>}
    {children}
  </div>
);

export type View = "picture" | "table";
export const useView = (): View =>
  useRoute().query.get("view") === "table" ? "table" : "picture";

export function Explorer(props: {
  fits: Fit[];
  /** Skills that nobody can help with now. */
  missing?: SkillRef[];
  mine: Held[];
  zone: string;
  actions: (fit: Fit) => ReactNode;
  below?: (fit: Fit) => ReactNode;
  /** What stands below it. */
  foot?: ReactNode;
}) {
  const { fits, mine, zone, missing = [] } = props;
  const { user } = useMe();
  const { query } = useRoute();
  const view = useView();
  const wide = useMedia("(width >= 1080px)");
  const asked = query.get("who");
  const chosen = fits.find((fit) => fit.key === asked) ?? fits[0];
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [view, wide]);
  const choose = (who: string) => {
    setQuery({ who });
    if (!wide && view === "table") setOpen(true);
  };
  if (!chosen) return null;
  const [petals, inside] = petalsOf(fits, missing, chosen.key);
  const label = "People who fit. Choose one to see why.";
  const detail = (
    <Chosen
      fit={chosen}
      zone={zone}
      actions={props.actions(chosen)}
      below={props.below?.(chosen)}
    />
  );
  const has = (test: (fit: Fit) => boolean) => petals.some((one) => one.people.some((p) => test(p.fit)));
  const more = fits.length - inside;
  return (
    <>
      <div className="discover-main">
        {view === "table" ? (
          <FitTable
            caption="People who fit, best first"
            fits={fits}
            mine={mine}
            chosen={wide || open ? chosen.key : undefined}
            onChoose={choose}
          />
        ) : wide ? (
          <Flower label={label} me={user} petals={petals} chosen={chosen.key} onChoose={choose} />
        ) : (
          <Strip label={label} petals={petals} chosen={chosen.key} onChoose={choose} />
        )}
        {view === "picture" && (
          <div className="discover-key">
            {has((fit) => Boolean(factOf(fit, "shared_time"))) && (
              <span>
                <i className="is-butter">
                  <Icon name="clock" size={14} />
                </i>
                {chosen.rough ? "Often free when you are" : "Free when you are"}
              </span>
            )}
            {has((fit) => fit.kind === "mentor" && givesOf(fit).length > 0) && (
              <span>
                <i className="is-ink">
                  <Icon name="swap" size={14} />
                </i>
                Wants to learn from you
              </span>
            )}
            {wide && <span>Where someone stands has no meaning.</span>}
            {more > 0 && (
              <Button look="text" size="s" onClick={() => setQuery({ view: "table" })}>
                {count(more, "more person fits", "more people fit")}. Show everyone in the {wide ? "table" : "list"}
              </Button>
            )}
          </div>
        )}
        {wide && props.foot}
      </div>
      {(wide || view === "picture") && <div className="discover-aside">{detail}</div>}
      {!wide && props.foot && <div className="discover-main">{props.foot}</div>}
      {!wide && view === "table" && (
        <Sheet open={open} onClose={() => setOpen(false)} title={chosen.person.display_name}>
          {detail}
        </Sheet>
      )}
      <p className="unseen" role="status">
        {count(fits.length, "person fits", "people fit")}. Chosen: {headline(chosen)}
      </p>
    </>
  );
}

/** "Figma and Python" for a sentence about skills. */
export const skillNames = (skills: SkillRef[]) => listOf(skills.map((one) => one.name));
