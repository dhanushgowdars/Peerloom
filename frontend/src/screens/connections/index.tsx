// How my skills join me with others: as a picture, and as a list with the same facts.
import { useEffect, useMemo, useState } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { type Place, useLinks, useSpace } from "../../app/space";
import { useAll, useData } from "../../lib/data";
import { count, firstName } from "../../lib/names";
import type { Graph, Request, Session, SkillRef, Suggestions } from "../../types";
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LinkButton,
  PageHead,
  Portrait,
  Segmented,
  Sheet,
  Skeleton,
  useMedia,
} from "../../ui";
import { Flower, type Petal, roomFor, type Standing, Strip } from "../discover/flower";
import { Explore } from "./explore";
import { Line } from "./line";
import { Past } from "./past";
import {
  type Friend,
  fromGraph,
  fromTogether,
  type LensName,
  mainTie,
  sentence,
  STATE,
  type Way,
} from "./ties";
import "./connections.css";

const LENSES: { value: LensName; label: string; title: string; way?: Way }[] = [
  { value: "help_me", label: "Can help me", title: "Who can help you", way: "learn" },
  { value: "together", label: "Learn together", title: "Who is learning it too", way: "both" },
  { value: "help_others", label: "I can help", title: "Who you can help", way: "teach" },
  { value: "completed", label: "Learned with", title: "Who you learned with" },
];
/** More people than this begin as a list. */
const MANY = 20;
/** More faces than this cover each other. The picture says how many it leaves out. */
const MOST = 16;

export default function Connections() {
  const space = useSpace();
  const { query } = useRoute();
  const lens = LENSES.find((one) => one.value === query.get("lens")) ?? LENSES[0]!;
  // What is below waits for the picture. It would otherwise move away while someone uses it.
  const [settled, setSettled] = useState(false);
  return (
    <div className="connections">
      <PageHead title={lens.title} />
      <Segmented
        label="Which people"
        value={lens.value}
        options={LENSES}
        onChange={(next) =>
          setQuery({ lens: next === "help_me" ? null : next, who: null, view: null })
        }
      />
      <View key={lens.value} space={space} lens={lens} onSettled={() => setSettled(true)} />
      {settled && lens.value === "completed" && <Past space={space} />}
      {settled && <Explore space={space} />}
    </div>
  );
}

function useFriends(space: Place, lens: LensName) {
  const both = lens === "together";
  const graph = useData<Graph>(both ? null : `${space.api}/graph?lens=${lens}&limit=100`);
  const skills = useAll<SkillRef>(both ? null : `${space.api}/skills`);
  const learners = useData<Suggestions>(
    both ? `${space.api}/suggestions?relationship=together&limit=100` : null,
  );
  const swaps = useData<Suggestions>(
    lens === "help_me" || lens === "help_others"
      ? `${space.api}/suggestions?relationship=exchange&limit=100`
      : null,
  );
  const requests = useAll<Request>(both ? `${space.api}/requests?box=all` : null);
  const coming = useAll<Session>(both ? `${space.api}/sessions?when=upcoming` : null);
  const past = useAll<Session>(both ? `${space.api}/sessions?when=past` : null);
  const needed = both ? [learners, requests, coming, past] : [graph, skills];
  const found = useMemo(() => {
    if (both)
      return learners.data && requests.data && coming.data && past.data
        ? fromTogether(learners.data.items, requests.data, [...coming.data, ...past.data])
        : null;
    return graph.data && skills.data
      ? fromGraph(
          graph.data,
          lens,
          skills.data,
          new Set(swaps.data?.items.map((one) => one.person.id)),
        )
      : null;
  }, [both, lens, graph.data, skills.data, swaps.data, learners.data, requests.data, coming.data, past.data]);
  return {
    found,
    error: needed.find((one) => one.error && !one.data)?.error,
    retry: async () => {
      await Promise.all(needed.map((one) => one.reload()));
    },
  };
}

type Placed = Standing & { friend: Friend };

/** Everyone once, below the skill that says most about you two. */
function petalsOf(people: Friend[], way: Way | undefined, most: number) {
  const petals = new Map<string, Petal<Placed>>();
  let inside = 0;
  for (const friend of people) {
    const tie = mainTie(friend, way);
    if (!tie || inside >= most) continue;
    const key = `${tie.way} ${tie.skill.id}`;
    if (!petals.has(key) && petals.size >= 6) continue;
    const petal = petals.get(key) ?? { key, name: tie.skill.name, way: tie.way, people: [] };
    petals.set(key, petal);
    const icon = STATE[tie.state].icon;
    petal.people.push({
      key: friend.person.id,
      friend,
      person: friend.person,
      line: tie.state,
      marks: [
        ...(friend.swap ? [{ icon: "swap", tone: "paper" } as const] : []),
        ...(icon ? [{ icon, tone: "butter" } as const] : []),
      ],
      says: [
        ...friend.ties.map((one) => sentence(one, friend.person)),
        friend.swap && "you could swap",
      ]
        .filter(Boolean)
        .join(", "),
    });
    inside++;
  }
  return { petals: [...petals.values()], inside };
}

function View(props: {
  space: Place;
  lens: (typeof LENSES)[number];
  onSettled: () => void;
}) {
  const { space, lens, onSettled } = props;
  const { user } = useMe();
  const { query } = useRoute();
  const wide = useMedia("(width >= 1080px)");
  const [open, setOpen] = useState(false);
  const { found, error, retry } = useFriends(space, lens.value);
  const settled = Boolean(found || error);
  useEffect(() => {
    if (settled) onSettled();
  }, [settled]);
  if (!found)
    return error ? <ErrorState error={error} retry={retry} /> : <Skeleton shape="page" times={2} />;
  const { people, total } = found;
  if (!people.length) return <Nobody lens={lens.value} space={space} />;
  const asked = query.get("view");
  const view = asked === "list" || asked === "picture" ? asked : total > MANY ? "list" : "picture";
  const chosen = people.find((one) => one.person.id === query.get("who")) ?? people[0]!;
  const skills = new Set(people.map((one) => mainTie(one, lens.way)?.skill.id)).size;
  const rings = people.length > roomFor(Math.min(skills, 6)) ? 2 : 1;
  // The one who is chosen is always in the picture.
  const first = [chosen, ...people.filter((one) => one !== chosen)];
  const room = Math.min(MOST, roomFor(Math.min(skills, 6), rings));
  const picked = new Set(petalsOf(first, lens.way, room).petals.flatMap((one) => one.people.map((p) => p.key)));
  const { petals, inside } = petalsOf(people.filter((one) => picked.has(one.person.id)), lens.way, room);
  const choose = (who: string) => {
    setQuery({ who });
    if (!wide && view === "list") setOpen(true);
  };
  const detail = <Detail friend={chosen} way={lens.way} space={space} />;
  const label = `${lens.title}. Choose someone to see what joins you.`;
  return (
    <div className="connections-view">
      <div className="connections-main">
        <div className="connections-bar">
          <p>
            {view === "picture" && inside < total
              ? `Showing ${inside} of ${count(total, "person", "people")}`
              : people.length < total
                ? `Showing ${people.length} of ${count(total, "person", "people")}`
                : count(total, "person", "people")}
          </p>
          <Segmented
            label="Show them as"
            value={view}
            options={[
              { value: "picture", label: "Graph" },
              { value: "list", label: "List" },
            ]}
            onChange={(next) => setQuery({ view: next })}
          />
        </div>
        {view === "list" ? (
          <List people={people} chosen={wide || open ? chosen.person.id : undefined} onChoose={choose} />
        ) : wide ? (
          <Flower
            allLines
            past={lens.value === "completed"}
            label={label}
            me={user}
            petals={petals}
            rings={rings}
            chosen={chosen.person.id}
            onChoose={choose}
          />
        ) : (
          <Strip past={lens.value === "completed"} label={label} petals={petals} chosen={chosen.person.id} onChoose={choose} />
        )}
        {view === "picture" && wide && <Key petals={petals} />}
        {view === "picture" && wide && inside < total && (
          <Button look="text" onClick={() => setQuery({ view: "list" })}>
            Show everyone in the list
          </Button>
        )}
      </div>
      {(wide || view === "picture") && <div className="connections-aside">{detail}</div>}
      {!wide && view === "list" && (
        <Sheet open={open} onClose={() => setOpen(false)} title={chosen.person.display_name}>
          {detail}
        </Sheet>
      )}
    </div>
  );
}

const KINDS: Record<Way, string> = {
  learn: "Can teach you",
  teach: "You can teach",
  both: "Could learn together",
};

function Key({ petals }: { petals: Petal<Placed>[] }) {
  const all = petals.flatMap((one) => one.people.map((who) => ({ who, way: one.way })));
  const states = (["can", "asked", "agreed", "done"] as const).filter((state) =>
    all.some((one) => one.who.line === state),
  );
  return (
    <ul className="connections-key" aria-label="What the picture means">
      {states.map((state) => {
        const ways = new Set(all.filter((one) => one.who.line === state).map((one) => one.way));
        return [...ways].map((way) => (
          <li key={state + way}>
            <Line state={state} way={way} />
            {state === "can" ? KINDS[way] : STATE[state].line}
          </li>
        ));
      })}
      {all.some((one) => one.who.friend.swap) && (
        <li>
          <i>
            <Icon name="swap" size={14} />
          </i>
          Could swap
        </li>
      )}
      <li>Where someone stands has no meaning</li>
    </ul>
  );
}

function List(props: { people: Friend[]; chosen?: string; onChoose: (id: string) => void }) {
  return (
    <ul className="connections-list">
      {props.people.map(({ person, ties, swap }) => (
        <li key={person.id}>
          <button
            type="button"
            aria-pressed={person.id === props.chosen}
            onClick={() => props.onChoose(person.id)}
          >
            <Portrait of={person} />
            <b>{person.display_name}</b>
            <span className="connections-ties">
              {ties.map((tie) => (
                <span key={tie.way + tie.skill.id}>
                  <Line state={tie.state} way={tie.way} />
                  <span>{sentence(tie, person)}</span>
                </span>
              ))}
              {swap && (
                <span>
                  <i>
                    <Icon name="swap" size={14} />
                  </i>
                  <span>You could swap</span>
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detail({ friend, way, space }: { friend: Friend; way?: Way; space: Place }) {
  const links = useLinks();
  const { person, ties, swap } = friend;
  const name = firstName(person.display_name);
  const main = mainTie(friend, way);
  const ask = ties.find((one) => one.way !== "teach" && one.state === "can");
  return (
    <section className="connections-detail" aria-label={person.display_name}>
      <div aria-live="polite">
        <h2>{main ? sentence(main, person) : person.display_name}</h2>
        <ul>
          {ties
            .filter((one) => one !== main)
            .map((one) => (
              <li key={one.way + one.skill.id}>
                <Icon name={one.way === "learn" ? "learn" : one.way === "teach" ? "teach" : "together"} />
                {sentence(one, person)}
              </li>
            ))}
          {swap && (
            <li>
              <Icon name="swap" />
              Each of you teaches something that the other wants
            </li>
          )}
          {main?.state === "can" && main.way === "teach" && (
            <li>
              <Icon name="info" />
              {name} can ask you for it. You cannot offer it here.
            </li>
          )}
        </ul>
      </div>
      <div className="connections-act">
        {ask && !space.ended && (
          <LinkButton
            look="butter"
            icon="calendar"
            href={links.ask(person.id, {
              skill: ask.skill.id,
              kind: ask.way === "both" ? "together" : "learn",
            })}
          >
            Find a time with {name}
          </LinkButton>
        )}
        <LinkButton look={ask && !space.ended ? "text" : "butter"} icon="person" href={links.person(person.id)}>
          More about {name}
        </LinkButton>
      </div>
      <Portrait of={person} shape="bare" size="fill" />
    </section>
  );
}

function Nobody({ lens, space }: { lens: LensName; space: Place }) {
  const links = useLinks();
  if (space.ended && lens !== "completed")
    return (
      <EmptyState
        title="This private space has ended"
        action={<LinkButton href={links.sessions()}>See your past sessions</LinkButton>}
      >
        You can still read what is here.
      </EmptyState>
    );
  const [title, text, href, button] = {
    help_me: [
      "Nobody is joined to you yet",
      "Someone appears here when they teach a skill that you want to learn.",
      links.profile,
      "Choose what you want to learn",
    ],
    together: [
      "Nobody is learning the same yet",
      "You see each other when both of you agreed to learn a skill together, and your levels are close.",
      links.discover({ kind: "together" }),
      "Look in Discover",
    ],
    help_others: [
      "Nobody needs what you teach yet",
      "Someone appears here when they want to learn a skill that you teach.",
      links.profile,
      "Add something you can teach",
    ],
    completed: [
      "Your first session will appear here",
      `It joins you with the person you learned with in ${space.isPair ? "this space" : "this community"}.`,
      links.discover(),
      "Find someone",
    ],
  }[lens] as [string, string, string, string];
  return (
    <EmptyState title={title} action={<LinkButton href={href}>{button}</LinkButton>}>
      {text}
    </EmptyState>
  );
}
