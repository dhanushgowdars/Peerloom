import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useState } from "react";
import { Icon } from "../../src/ui/icon";
import { type Facts, facts, first, useBoard } from "../data";
import { Portrait } from "../portraits";
import { Exchange, Why } from "./parts";

// The picture is drawn in these units, and scales with the page.
const W = 760;
const H = 640;
const MIDDLE = { x: W / 2, y: H / 2 };
const OUT = 236;
const IN = 124;
const point = (radius: number, turn: number) => ({
  x: MIDDLE.x + radius * Math.cos((turn * Math.PI) / 180),
  y: MIDDLE.y + radius * Math.sin((turn * Math.PI) / 180),
});
const place = (p: { x: number; y: number }) => ({
  left: `${(p.x / W) * 100}%`,
  top: `${(p.y / H) * 100}%`,
});

/** Along a circle around me, from one turn to another. */
function arc(radius: number, from: number, to: number) {
  const a = point(radius, from);
  const b = point(radius, to);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M${a.x} ${a.y}A${radius} ${radius} 0 ${large} ${to > from ? 1 : 0} ${b.x} ${b.y}`;
}

/** Bends around me, never through me, from one place on the outer circle to a place further in. */
function bend(from: number, to: number, end: number) {
  const by = ((to - from + 540) % 360) - 180;
  // A long way round passes between me and the other skills, so that it touches none of them.
  const round = Math.abs(by) > 110 ? IN + 6 : IN + 30 + (Math.abs(by) / 180) * 80;
  const [a, b, c, d] = [
    point(OUT, from),
    point(round, from + by * 0.25),
    point(round, from + by * 0.75),
    point(end, to),
  ] as const;
  return `M${a.x} ${a.y}C${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`;
}

/** Straight between a skill and me. */
const spoke = (turn: number, from: number, to: number) =>
  `${point(from, turn).x} ${point(from, turn).y}L${point(to, turn).x} ${point(to, turn).y}`;

type Petal = {
  key: string;
  name: string;
  teach: boolean;
  people: { who: Facts; turn: number }[];
  from: number;
  to: number;
  middle: number;
};

/** One petal for each skill: the ones I want, with their teachers, and the ones I teach. */
function petals(people: Facts[], wants: string[], teaches: string[]): Petal[] {
  const parts = [
    ...wants.map((name) => ({
      name,
      teach: false,
      people: people.filter((one) => one.who.wanted.name === name),
    })),
    ...teaches.map((name) => ({ name, teach: true, people: [] as Facts[] })),
  ];
  const steps = parts.reduce((sum, part) => sum + Math.max(part.people.length - 1, 0), 0);
  const free = 360 - parts.length * 46;
  const step = Math.min(33, free / Math.max(steps, 1));
  const rest = (360 - steps * step) / parts.length;
  let turn = -90 - (Math.max((parts[0]?.people.length ?? 1) - 1, 0) * step) / 2;
  return parts.map((part) => {
    const from = turn;
    const to = from + Math.max(part.people.length - 1, 0) * step;
    turn = to + rest;
    return {
      ...part,
      key: `${part.teach}${part.name}`,
      people: part.people.map((who, i) => ({ who, turn: from + i * step })),
      from,
      to,
      middle: (from + to) / 2,
    };
  });
}

function Flower(props: { people: Facts[]; chosen: Facts; onChoose: (id: string) => void }) {
  const { board } = useBoard();
  const { chosen } = props;
  const skill = (direction: string) =>
    board.skills.filter((s) => s.direction === direction).map((s) => s.skill.name);
  const all = petals(props.people, skill("learn"), skill("teach"));
  const home = all.find((petal) => petal.people.some((p) => p.who.id === chosen.id));
  const at = home?.people.find((p) => p.who.id === chosen.id)?.turn ?? 0;
  const given = all.find((petal) => petal.teach && petal.name === chosen.swaps[0]?.name);
  return (
    <div className="flower">
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {all.map((petal, i) => (
          <path
            key={petal.key}
            className={`petal ${petal.teach ? "petal-teach" : `petal-${i % 3}`}`}
            d={arc(OUT, petal.from, petal.to + 0.01)}
          />
        ))}
        {home && (
          <g key={chosen.id} className="route">
            <path pathLength={1} d={`${bend(at, home.middle, IN)}L${spoke(home.middle, IN, 40)}`} />
            {given && (
              <path
                className="route-back"
                pathLength={1}
                d={`M${spoke(given.middle, 40, OUT)}${bend(given.middle, at, OUT)}`}
              />
            )}
          </g>
        )}
      </svg>
      <span className="flower-me" style={place(MIDDLE)}>
        <Portrait name={board.user.display_name} set="people" sample={board.space.is_sample} />
        <b>You</b>
      </span>
      {all.map((petal) => (
        <span
          key={petal.key}
          className={petal.teach ? "flower-skill teach" : "flower-skill"}
          style={place(point(petal.teach ? OUT : IN, petal.middle))}
        >
          {petal.teach && <small>You teach</small>}
          {petal.name}
          {!petal.teach && petal.people.length === 0 && <small>Nobody teaches this yet</small>}
        </span>
      ))}
      <ul>
        {all.flatMap((petal) =>
          petal.people.map(({ who, turn }) => (
            <li key={who.id} style={place(point(OUT, turn))}>
              <button
                type="button"
                className="flower-person"
                aria-pressed={who.id === chosen.id}
                onClick={() => props.onChoose(who.id)}
              >
                <Portrait name={who.name} set="people" sample={board.space.is_sample} />
                {(who.times.length > 0 || who.swaps.length > 0) && (
                  <span className="marks">
                    {who.times.length > 0 && <Icon name="clock" size={14} />}
                    {who.swaps.length > 0 && <Icon name="swap" size={14} />}
                  </span>
                )}
                <b>{first(who.name)}</b>
                <span className="unseen">
                  teaches {who.who.taught.name}
                  {who.times.length > 0 && ", free when you are"}
                  {who.swaps.length > 0 && ", wants to swap"}
                </span>
              </button>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

function Person({ who }: { who: Facts }) {
  const { board } = useBoard();
  return (
    <section className="chosen" aria-live="polite" aria-label={who.name}>
      <div className="chosen-top">
        <Exchange
          one={board.user.display_name}
          other={who.name}
          learns={who.who.taught.name}
          gives={who.swaps[0]?.name}
          sample={board.space.is_sample}
        />
      </div>
      <h2>
        {who.name} can teach you {who.who.taught.name}
      </h2>
      <Why of={who} />
      <a className="go" href={`#/a/schedule?${who.id}`}>
        Find a time with {first(who.name)}
      </a>
    </section>
  );
}

function List({ people }: { people: Facts[] }) {
  const { board } = useBoard();
  return (
    <ol className="people-list">
      {people.map((who) => (
        <li key={who.id}>
          <Portrait name={who.name} set="people" sample={board.space.is_sample} />
          <div>
            <h2>{who.name}</h2>
            <Why of={who} />
          </div>
          <a className="go soft" href={`#/a/schedule?${who.id}`}>
            Find a time<span className="unseen"> with {who.name}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

export function Find() {
  const { board } = useBoard();
  const people = board.suggestions.items.map(facts);
  const asked = location.hash.split("?")[1];
  const [id, setId] = useState(asked ?? people[0]?.id);
  const [view, setView] = useState("picture");
  const chosen = people.find((one) => one.id === id) ?? people[0];
  if (!chosen)
    return (
      <div className="a-failed">
        <h1>Nobody here can help you yet</h1>
        <p>Add a skill that you want to learn, and look again.</p>
      </div>
    );
  return (
    <>
      <header className="find-head">
        <div>
          <h1>Who can teach you</h1>
          <p>Choose a person to see how you fit together.</p>
        </div>
        <ToggleGroup.Root
          className="switch"
          type="single"
          value={view}
          onValueChange={(next) => next && setView(next)}
          aria-label="Show people as"
        >
          <ToggleGroup.Item value="picture">Picture</ToggleGroup.Item>
          <ToggleGroup.Item value="list">List</ToggleGroup.Item>
        </ToggleGroup.Root>
      </header>
      {view === "picture" ? (
        <div className="find">
          <div>
            <Flower people={people} chosen={chosen} onChoose={setId} />
            <p className="key">
              <span>
                <Icon name="clock" size={16} /> Free when you are
              </span>
              <span>
                <Icon name="swap" size={16} /> Wants to learn from you
              </span>
              <span>Distance has no meaning.</span>
            </p>
          </div>
          <Person who={chosen} />
        </div>
      ) : (
        <List people={people} />
      )}
    </>
  );
}
