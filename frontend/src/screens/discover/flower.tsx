// The picture of who fits: you in the middle, a petal for each skill, and people on the petals.
// Everything in it is also in the table. Where someone stands has no meaning.
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { firstName } from "../../lib/names";
import type { Ref } from "../../types";
import { Icon, type IconName, Portrait } from "../../ui";
import "./flower.css";

export type Petal<T> = {
  key: string;
  name: string;
  /** learn: the skill comes to me. teach: it goes from me. both: we learn it together. */
  way: "learn" | "teach" | "both";
  href?: string;
  /** Said below the name when nobody stands here. */
  note?: string;
  people: T[];
};
export type Standing = {
  key: string;
  person: Ref;
  marks: { icon: IconName; tone: "butter" | "mint" | "paper" }[];
  /** What the picture shows about them, for screen readers. */
  says: string;
  /** For a swap: the petal that goes back to them. */
  back?: string;
  /** How the line to them is drawn, when every line is drawn. */
  line?: string;
};

type Point = { x: number; y: number };
const SKILL = 124;
const FIRST = 236;
const RING = 94;

const point = (radius: number, turn: number): Point => ({
  x: radius * Math.cos((turn * Math.PI) / 180),
  y: radius * Math.sin((turn * Math.PI) / 180),
});
const at = (p: Point) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

function arc(radius: number, from: number, to: number) {
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M${at(point(radius, from))}A${radius} ${radius} 0 ${large} 1 ${at(point(radius, to + 0.01))}`;
}

/** Bends around me, never through me, from a place further out to one further in. */
function bend(start: number, from: number, to: number, end: number) {
  const by = ((to - from + 540) % 360) - 180;
  const round = Math.abs(by) > 110 ? SKILL + 6 : SKILL + 30 + (Math.abs(by) / 180) * 80;
  return `M${at(point(start, from))}C${at(point(round, from + by * 0.25))} ${at(
    point(round, from + by * 0.75),
  )} ${at(point(end, to))}`;
}

/** How many people one ring can hold beside these petals, so that nobody covers anybody. */
export const roomFor = (petals: number, rings = 1) =>
  Math.max(4, Math.floor((360 - petals * 46) / (rings > 1 ? 21 : 29)) * rings + petals);

function layout<T extends Standing>(petals: Petal<T>[], rings: number) {
  const columns = petals.map((petal) => Math.ceil(petal.people.length / rings));
  const steps = columns.reduce((sum, many) => sum + Math.max(many - 1, 0), 0);
  const few = columns.reduce((sum, many) => sum + many, 0) <= 5 && petals.length <= 2;
  const gap = rings > 1 ? 54 : 46;
  const step = Math.min(few ? 42 : 33, (360 - petals.length * gap) / Math.max(steps, 1));
  const rest = (360 - steps * step) / Math.max(petals.length, 1);
  let turn = -90 - (Math.max((columns[0] ?? 1) - 1, 0) * step) / 2;
  const placed = petals.map((petal, n) => {
    const from = turn;
    const to = from + Math.max((columns[n] ?? 1) - 1, 0) * step;
    turn = to + rest;
    return {
      ...petal,
      from,
      to,
      middle: (from + to) / 2,
      standing: petal.people.map((who, i) => {
        const ring = i % rings;
        const lean = ring % 2 && columns[n]! > 1 ? -step / 2 : 0;
        return {
          who,
          turn: from + Math.floor(i / rings) * step + lean,
          radius: FIRST + ring * RING,
        };
      }),
    };
  });
  // Someone above me and someone below me make a tall picture, so large faces would meet the skills.
  const tall = columns.filter(Boolean).length > 1 && steps < 2;
  return { placed, size: few && !tall ? 116 : rings > 1 ? 72 : 84 };
}

/** The part of the plane that is used, so that a few people are not lost in an empty square. */
function frame(points: Point[], margin: number, below: number, least: number) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let [left, right] = [Math.min(...xs) - margin, Math.max(...xs) + margin];
  const [top, bottom] = [Math.min(...ys) - margin, Math.max(...ys) + Math.max(margin, below)];
  const missing = (bottom - top) * least - (right - left);
  if (missing > 0) [left, right] = [left - missing / 2, right + missing / 2];
  return { left, top, width: right - left, height: bottom - top };
}

export function Flower<T extends Standing>(props: {
  label: string;
  me: Ref;
  petals: Petal<T>[];
  chosen?: string;
  onChoose: (key: string) => void;
  /** Draw a line to everyone, and not only to the one who is chosen. */
  allLines?: boolean;
  /** Everything here has already taken place. */
  past?: boolean;
  rings?: number;
  children?: ReactNode;
}) {
  const { me, petals, chosen, allLines, rings = 1 } = props;
  const { placed, size } = layout(petals, rings);
  const wide = 132 + (rings - 1) * RING + (size > 90 ? 32 : 0);
  const middle = FIRST + ((rings - 1) * RING) / 2;
  const everyone = placed.flatMap((petal, n) =>
    petal.standing.map((one) => ({ ...one, bed: `is-${petal.way} is-${n % 3}` })),
  );
  const view = frame(
    [
      { x: 0, y: 0 },
      ...placed.flatMap((petal) => [
        point(middle, petal.from),
        point(middle, petal.to),
        point(petal.people.length ? SKILL : middle, petal.middle),
      ]),
      ...everyone.map((one) => point(middle, one.turn)),
      // The highest and lowest places of a long arc can lie between two people.
      ...placed.flatMap((petal) =>
        [-90, 0, 90, 180, 270].filter((t) => t > petal.from && t < petal.to).map((t) => point(middle, t)),
      ),
    ],
    wide / 2 + 4,
    72,
    1.12,
  );
  const place = (p: Point) => ({
    left: `${((p.x - view.left) / view.width) * 100}%`,
    top: `${((p.y - view.top) / view.height) * 100}%`,
  });
  const home = placed.find((petal) => petal.standing.some((one) => one.who.key === chosen));
  const spot = home?.standing.find((one) => one.who.key === chosen);
  const way = home?.way;
  const given = placed.find((petal) => petal.key === spot?.who.back);
  const skillAt = (petal: (typeof placed)[number]) => (petal.people.length ? SKILL : middle);

  return (
    <div
      className={`discover-flower${rings > 1 ? " is-many" : ""}`}
      role="group"
      aria-label={props.label}
      style={
        {
          "--vw": view.width.toFixed(1),
          "--ratio": (view.width / view.height).toFixed(3),
          "--face": size,
        } as CSSProperties
      }
    >
      <svg
        viewBox={`${view.left} ${view.top} ${view.width} ${view.height}`}
        aria-hidden="true"
      >
        {placed.map((petal, n) => (
          <path
            key={petal.key}
            className={`discover-petal is-${petal.way} is-${n % 3}`}
            strokeWidth={petal.people.length ? wide : 126}
            d={arc(middle, petal.from, petal.to)}
          />
        ))}
        {allLines &&
          placed.map(
            (petal) =>
              petal.people.length > 0 && (
                <g key={petal.key} className={`discover-lines is-${petal.way}`}>
                  <path
                    className="is-trunk"
                    d={`M${at(point(SKILL, petal.middle))}L${at(point(40, petal.middle))}`}
                  />
                  {petal.standing.map(({ who, turn, radius }) => {
                    const d = bend(radius - size / 2, turn, petal.middle, SKILL);
                    const on = who.key === chosen ? " is-chosen" : "";
                    return (
                      <g key={who.key} className={`is-${who.line ?? "can"}${on}`}>
                        <path d={d} />
                        {who.line === "done" && <path className="is-inner" d={d} />}
                      </g>
                    );
                  })}
                </g>
              ),
          )}
        {!allLines && home && spot && (
          <g key={chosen} className={`discover-route is-${way}`}>
            <path
              pathLength={way === "both" ? undefined : 1}
              d={`${bend(spot.radius, spot.turn, home.middle, SKILL)}L${at(point(40, home.middle))}`}
            />
            {given && (
              <path
                className="is-back"
                pathLength={1}
                d={`M${at(point(40, given.middle))}L${at(point(skillAt(given), given.middle))}${bend(
                  skillAt(given), given.middle, spot.turn, spot.radius,
                )}`}
              />
            )}
          </g>
        )}
      </svg>
      <span className="discover-me" style={place({ x: 0, y: 0 })}>
        <Portrait of={me} shape="round" />
        <b>You</b>
      </span>
      {placed.map((petal) => {
        const inside = (
          <>
            {petal.way === "teach" && <small>{props.past ? "You taught" : "You teach"}</small>}
            {petal.way === "both" && <small>You both learn</small>}
            <span className="discover-skill-name">{petal.name}</span>
            {petal.note && <small>{petal.note}</small>}
          </>
        );
        const look = {
          className: `discover-skill is-${petal.way}`,
          style: place(point(skillAt(petal), petal.middle)),
        };
        return petal.href ? (
          <a key={petal.key} href={petal.href} {...look}>
            {inside}
          </a>
        ) : (
          <span key={petal.key} {...look}>
            {inside}
          </span>
        );
      })}
      <ul>
        {everyone.map(({ who, turn, radius, bed }) => (
          <li
            key={who.key}
            className={point(radius, turn).x < -1 ? `${bed} is-left` : bed}
            style={place(point(radius, turn))}
          >
            <button
              type="button"
              aria-pressed={who.key === chosen}
              onClick={() => props.onChoose(who.key)}
            >
              <Portrait of={who.person} shape="round" />
              <Marks of={who} />
              <b>{firstName(who.person.display_name)}</b>
              <span className="unseen">, {who.says}</span>
            </button>
          </li>
        ))}
      </ul>
      {props.children}
    </div>
  );
}

const Marks = ({ of }: { of: Standing }) =>
  of.marks.length ? (
    <span className="discover-marks" aria-hidden="true">
      {of.marks.map((mark) => (
        <i key={mark.icon} className={`is-${mark.tone}`}>
          <Icon name={mark.icon} size={14} />
        </i>
      ))}
    </span>
  ) : null;

/** The same petals in one line, for a phone. */
export function Strip<T extends Standing>(props: {
  label: string;
  petals: Petal<T>[];
  chosen?: string;
  onChoose: (key: string) => void;
  past?: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Whoever is chosen is in view, also when an address chose them.
  useEffect(() => {
    const box = strip.current;
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !on) return;
    const from = on.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollLeft += from - (box.clientWidth - on.clientWidth) / 2;
  }, [props.chosen]);
  return (
    <div ref={strip} className="discover-strip" role="group" aria-label={props.label}>
      {props.petals
        .filter((petal) => petal.people.length)
        .map((petal, n) => (
          <div key={petal.key} className={`discover-bed is-${petal.way} is-${n % 3}`}>
            <span className={`discover-skill is-${petal.way}`}>
              {petal.way === "teach" && (props.past ? "You taught " : "You teach ")}
              {petal.name}
              {petal.way === "both" && ", together"}
            </span>
            <ul>
              {petal.people.map((who) => (
                <li key={who.key}>
                  <button
                    type="button"
                    aria-pressed={who.key === props.chosen}
                    onClick={() => props.onChoose(who.key)}
                  >
                    <Portrait of={who.person} shape="round" />
                    <Marks of={who} />
                    <b>{firstName(who.person.display_name)}</b>
                    <span className="unseen">, {who.says}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
