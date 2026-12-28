// The picture of who is linked to whom. It draws only what the API returns for this reader,
// and everything in it is also in a list on the same page.
import { type PointerEvent as Pointer, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";
import type { Graph, Link, Ref } from "./types";
import { PersonSwatch } from "./weave";

const SIZE = 720;
const MIDDLE = SIZE / 2;

type Point = { x: number; y: number };
/** How far out things stand. A small picture has fewer people, so they can be closer. */
const FAR = { skills: [170, 125], people: 315, ring: 52 };
const NEAR = { skills: [92, 92], people: 172, ring: 0 };
export const SMALL_VIEW = `${MIDDLE - 215} ${MIDDLE - 215} 430 430`;

/**
 * You in the middle, skills around you, and people outside. Each skill gets a part of the
 * circle that fits its people, so nothing jumps, and the same answer always looks the same.
 */
function layout(graph: Graph, small?: boolean) {
  const size = small ? NEAR : FAR;
  const at = (angle: number, radius = 0): Point => ({
    x: MIDDLE + radius * Math.cos(angle),
    y: MIDDLE + radius * Math.sin(angle),
  });
  const people = new Set(graph.people.map((person) => person.id));
  const linked = new Map<string, string[]>(); // The people of each skill
  const first = new Map<string, string>(); // The skill that each person stands beside
  for (const link of graph.links) {
    const [person, skill] = people.has(link.source)
      ? [link.source, link.target]
      : [link.target, link.source];
    if (!people.has(person) || first.has(person)) continue;
    first.set(person, skill);
    linked.set(skill, [...(linked.get(skill) ?? []), person]);
  }
  const places = new Map<string, Point>([[graph.me.id, { x: MIDDLE, y: MIDDLE }]]);
  const weight = (skill: string) => Math.max(1.4, linked.get(skill)?.length ?? 0);
  const total = graph.skills.reduce((sum, skill) => sum + weight(skill.id), 0);
  const rings = graph.people.length > 36 ? 3 : graph.people.length > 14 ? 2 : 1;
  let angle = -Math.PI / 2;
  for (const [n, skill] of graph.skills.entries()) {
    const part = (weight(skill.id) / total) * 2 * Math.PI;
    const close = graph.skills.length > 10 && n % 2 === 1;
    places.set(skill.id, at(angle + part / 2, size.skills[close ? 1 : 0]));
    const near = linked.get(skill.id) ?? [];
    for (const [index, person] of near.entries())
      places.set(
        person,
        at(
          angle + (part * (index + 0.5)) / near.length,
          size.people - ((index + n) % rings) * size.ring,
        ),
      );
    angle += part;
  }
  return places;
}

const STATES = ["requested", "confirmed", "completed"];
const short = (name: string, most: number) =>
  name.length > most ? `${name.slice(0, most - 1)}…` : name;

export function GraphPicture(props: {
  graph: Graph;
  lit?: string;
  onLight?: (id?: string) => void;
  personLink: (person: Ref) => string;
  skillLink: (id: string) => string;
  /** Leave it out for keyboards and screen readers, because the list beside it says the same. */
  extra?: boolean;
  /** Closer together, for a narrow screen with few people. */
  small?: boolean;
}) {
  const { graph, extra, small, onLight } = props;
  const [own, setOwn] = useState<string>();
  const lit = props.lit ?? own;
  const places = useMemo(() => layout(graph, small), [graph, small]);
  const near = useMemo(() => {
    const found = new Set<string>();
    if (!lit) return found;
    found.add(lit);
    for (const link of graph.links)
      if (link.source === lit || link.target === lit) found.add(link.source).add(link.target);
    return found;
  }, [graph, lit]);
  const light = (id?: string) => {
    setOwn(id);
    onLight?.(id);
  };
  const people = new Set(graph.people.map((person) => person.id));

  const stateOf = (link: Link) => {
    const state = graph.connections
      .filter(
        (one) =>
          (one.person_id === link.source || one.person_id === link.target) &&
          (one.skill_id === link.source || one.skill_id === link.target),
      )
      .reduce((most, one) => Math.max(most, STATES.indexOf(one.state)), -1);
    return STATES[state] ?? "suggested";
  };
  const node = (id: string) => ({
    className: `node${lit && !near.has(id) ? " dim" : ""}`,
    tabIndex: extra ? -1 : undefined,
    onPointerEnter: () => light(id),
    onPointerLeave: () => light(undefined),
    onFocus: () => light(id),
    onBlur: () => light(undefined),
  });
  return (
    <g>
      {graph.links.map((link) => {
        const from = places.get(link.source);
        const to = places.get(link.target);
        if (!from || !to) return null;
        const person = people.has(link.source) || people.has(link.target);
        const state = person ? stateOf(link) : "mine";
        const d = `M${from.x} ${from.y}L${to.x} ${to.y}`;
        const dim = lit && !(near.has(link.source) && near.has(link.target)) ? " dim" : "";
        const base = `edge ${link.kind} ${state}${dim}`;
        return (
          <g key={link.kind + link.source + link.target}>
            <path className={base} d={d} />
            {state === "completed" && <path className={`edge second${dim}`} d={d} />}
          </g>
        );
      })}
      {graph.skills.map((skill) => {
        const place = places.get(skill.id) as Point;
        const name = short(skill.name, 18);
        const width = name.length * 8.4 + 18;
        return (
          <a
            key={skill.id}
            href={props.skillLink(skill.id)}
            aria-label={skill.name}
            {...node(skill.id)}
          >
            <title>{skill.name}</title>
            <rect
              className="skill-node"
              x={place.x - width / 2}
              y={place.y - 15}
              width={width}
              height={30}
              rx={3}
            />
            <text className="skill-text" x={place.x} y={place.y + 5}>
              {name}
            </text>
          </a>
        );
      })}
      {graph.people.map((person) => {
        const place = places.get(person.id);
        if (!place) return null;
        return (
          <a
            key={person.id}
            href={props.personLink(person)}
            aria-label={person.display_name}
            {...node(person.id)}
          >
            <title>{person.display_name}</title>
            <circle className="hit" cx={place.x} cy={place.y + 6} r={28} />
            <g transform={`translate(${place.x - 17} ${place.y - 20})`}>
              <PersonSwatch person={person} size={34} />
            </g>
            <text className="person-text" x={place.x} y={place.y + 30}>
              {short(person.display_name, 12)}
            </text>
          </a>
        );
      })}
      <g transform={`translate(${MIDDLE - 24} ${MIDDLE - 24})`}>
        <rect className="me-node" x={-5} y={-5} width={58} height={58} rx={5} />
        <PersonSwatch person={graph.me} size={48} />
      </g>
      <text className="person-text me" x={MIDDLE} y={MIDDLE + 48}>
        You
      </text>
    </g>
  );
}

type View = { x: number; y: number; scale: number };
const WHOLE: View = { x: 0, y: 0, scale: 1 };

/** The same picture, to move and enlarge. The page itself still scrolls as usual. */
export function MovableGraph(props: Parameters<typeof GraphPicture>[0]) {
  const [view, setView] = useState(WHOLE);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean }>(undefined);
  const inside = ({ x, y, scale }: View): View => {
    const least = SIZE - SIZE * scale;
    return { scale, x: Math.min(0, Math.max(least, x)), y: Math.min(0, Math.max(least, y)) };
  };
  const zoom = (by: number) =>
    setView((old) => {
      const scale = Math.min(3, Math.max(1, old.scale * by));
      const keep = (offset: number) => MIDDLE - ((MIDDLE - offset) / old.scale) * scale;
      return inside({ scale, x: keep(old.x), y: keep(old.y) });
    });
  function move(event: Pointer) {
    const start = drag.current;
    if (!start || !svg.current) return;
    const unit = (props.small ? 430 : SIZE) / svg.current.clientWidth;
    const dx = (event.clientX - start.x) * unit;
    const dy = (event.clientY - start.y) * unit;
    if (!start.moved && Math.hypot(dx, dy) < 6) return;
    if (!start.moved) svg.current.setPointerCapture(event.pointerId);
    start.moved = true;
    setView(inside({ ...start.view, x: start.view.x + dx, y: start.view.y + dy }));
  }
  return (
    <div className="graph-frame">
      <svg
        ref={svg}
        className={`graph${view.scale > 1 ? " zoomed" : ""}`}
        viewBox={props.small ? SMALL_VIEW : `0 0 ${SIZE} ${SIZE}`}
        role="group"
        aria-label="Picture of your connections. The list shows the same."
        onPointerDown={(event) => {
          if (view.scale > 1)
            drag.current = { x: event.clientX, y: event.clientY, view, moved: false };
        }}
        onPointerMove={move}
        onPointerUp={() => {
          // Kept until the click that follows, so that a drag never opens a link.
          setTimeout(() => (drag.current = undefined));
        }}
        onPointerCancel={() => (drag.current = undefined)}
        onClickCapture={(event) => {
          if (drag.current?.moved) event.preventDefault();
        }}
        onDragStart={(event) => event.preventDefault()}
      >
        <g className="movable" transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          <GraphPicture {...props} />
        </g>
      </svg>
      <div className="graph-tools">
        <button
          type="button"
          aria-label="Enlarge"
          disabled={view.scale >= 3}
          onClick={() => zoom(1.4)}
        >
          <Icon name="zoomIn" />
        </button>
        <button
          type="button"
          aria-label="Make smaller"
          disabled={view.scale <= 1}
          onClick={() => zoom(1 / 1.4)}
        >
          <Icon name="zoomOut" />
        </button>
        <button
          type="button"
          aria-label="Show everything"
          disabled={view.scale === 1}
          onClick={() => setView(WHOLE)}
        >
          <Icon name="fit" />
        </button>
      </div>
    </div>
  );
}
