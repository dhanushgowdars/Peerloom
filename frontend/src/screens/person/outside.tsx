// Someone from outside my communities: only what they chose to show there.
import { useState } from "react";
import { go, linksFor } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import type { ContactKind, Discovery, PublicPerson, PublishedSkill } from "../../contracts";
import { useData, useLists } from "../../lib/data";
import { firstName, listOf, nameIn } from "../../lib/names";
import {
  EmptyState,
  ErrorState,
  type IconName,
  LinkButton,
  Place,
  RadioCards,
  Section,
  Skeleton,
} from "../../ui";
import { Closed, Off } from "../discover/beyond";
import { Duo } from "../discover/chosen";
import { AskToConnect, ContactActions, useConnected } from "../discover/contacts";
import { Facts, Hero } from "./hero";
import { Safety } from "./safety";
import { Skills } from "./skills";

type Option = { kind: ContactKind; skill: PublishedSkill["skill"]; title: string };

/** What the three set sentences could truly say, from what both of us publish. */
function optionsOf(mine: PublishedSkill[], theirs: PublishedSkill[], name: string): Option[] {
  const has = (list: PublishedSkill[], way: string, id: string) =>
    list.find((one) => one.direction === way && one.skill.id === id);
  const wanted: Option[] = [];
  const others: Option[] = [];
  for (const { skill, direction, study_together } of theirs) {
    const learn = has(mine, "learn", skill.id);
    if (direction === "teach")
      (learn ? wanted : others).push({
        kind: "learn_from",
        skill,
        title: `Learn ${skill.name} from ${name}`,
      });
    else {
      if (study_together && learn?.study_together)
        wanted.push({ kind: "together", skill, title: `Learn ${skill.name} together` });
      if (has(mine, "teach", skill.id))
        wanted.push({ kind: "teach", skill, title: `Teach ${name} ${skill.name}` });
    }
  }
  return [...wanted, ...others];
}

export function OutsidePage({ id }: { id: string }) {
  const links = useLinks();
  const person = useData<PublicPerson>(`/discover/${id}`);
  const mine = useData<Discovery>("/me/discovery");
  const back = links.discover({ reach: "beyond" });
  if (person.error && !person.data) {
    if (person.error.code === "discovery_off") return <Off />;
    if (person.error.code === "discovery_closed" && mine.data)
      return (
        <>
          <h1 className="unseen">Someone from Discover</h1>
          <Closed mine={mine.data} />
        </>
      );
    if (person.error.status === 404)
      return (
        <EmptyState
          title="This person cannot be seen now"
          action={<LinkButton href={back}>Back to Discover</LinkButton>}
        >
          They may have switched discovery off, or are no longer here.
        </EmptyState>
      );
    return <ErrorState error={person.error} retry={person.reload} />;
  }
  if (!person.data || !mine.data) return <Skeleton shape="page" />;
  return <Found data={person.data} mine={mine.data} back={back} />;
}

function Found({ data, mine, back }: { data: PublicPerson; mine: Discovery; back: string }) {
  const { user } = useMe();
  const lists = useLists();
  const { person, contact, usual_times } = data;
  const name = firstName(person.display_name);
  const options = optionsOf(mine.skills, data.skills, name);
  const [picked, setPicked] = useState(0);
  const option = options[picked] ?? options[0];
  const connected = useConnected(contact);
  const waiting = contact?.status === "pending";
  const learns = options.find((one) => one.kind === "learn_from" && isMine(one, "learn"));
  const gives = options.find((one) => one.kind === "teach");
  const both = options.find((one) => one.kind === "together");

  function isMine(one: Option, way: string) {
    return mine.skills.some((held) => held.direction === way && held.skill.id === one.skill.id);
  }
  const facts: [IconName, string, React.ReactNode][] = [];
  if (data.languages?.length)
    facts.push([
      "languages",
      "Speaks",
      listOf(data.languages.map((one) => `${nameIn(lists.data?.languages, one.code)} (${one.comfort})`)),
    ]);
  if (data.city || data.country_code)
    facts.push(["place", "Lives in", <Place key="p" city={data.city} country={data.country_code} />]);
  if (data.institution)
    facts.push([
      "school",
      "Studies at",
      <>
        {data.institution} <span className="soft">(not checked)</span>
      </>,
    ]);
  if (data.department)
    facts.push(["learn", "Department", nameIn(lists.data?.departments, data.department)]);
  if (usual_times.length)
    facts.push([
      "clock",
      "Often free",
      <>
        {listOf(usual_times.map((one) => nameIn(lists.data?.usual_times, one)))}{" "}
        <span className="soft">(in their own time)</span>
      </>,
    ]);
  const text = connected
    ? `You and ${name} are connected.`
    : waiting
      ? contact.i_sent
        ? `You asked ${name} to connect. They have not answered yet.`
        : `${name} asks to connect with you.`
      : learns && gives
        ? `${name} teaches ${learns.skill.name}, and wants to learn ${gives.skill.name}.`
        : learns
          ? `${name} teaches ${learns.skill.name}, which you want to learn.`
          : both
            ? `You both want to learn ${both.skill.name}.`
            : gives
              ? `${name} wants to learn ${gives.skill.name}, which you teach.`
              : `What you publish and what ${name} publishes have nothing in common yet.`;
  return (
    <div className="person">
      <Hero
        person={person}
        back={{ href: back, label: "Discover" }}
        role="From outside your communities"
        text={text}
        duo={
          learns || gives || both ? (
            <Duo
              other={person}
              me={user}
              learns={learns?.skill.name}
              gives={gives?.skill.name}
              both={!learns && !gives ? both?.skill.name : undefined}
            />
          ) : undefined
        }
      >
        {contact && (connected || waiting) ? (
          <ContactActions contact={contact} ground="field" />
        ) : (
          option && <AskToConnect person={person} skill={option.skill} kind={option.kind} />
        )}
      </Hero>

      <div className="person-cols">
        {!connected && !waiting && options.length > 1 && (
          <Section title="What to ask for">
            <RadioCards
              hideLegend
              legend={`What do you want to ask ${name}?`}
              options={options.slice(0, 6).map((one, n) => ({ value: String(n), title: one.title }))}
              value={String(picked)}
              onChange={(value) => setPicked(Number(value))}
            />
            <p className="soft person-small">
              {name} gets one set sentence about this. You can write to each other after they
              accept.
            </p>
          </Section>
        )}
        <Section title={`What ${name} shows`}>
          {facts.length ? <Facts items={facts} /> : <p className="soft">Only their skills.</p>}
        </Section>
      </div>
      <Skills skills={data.skills} />
      {connected && contact && (
        <Section title="Your private space">
          <p>
            You see each other’s account name and time zone there, agree on times, and meet.
          </p>
          <LinkButton look="soft" icon="lock" href={linksFor(contact.space_id).home}>
            Open your space
          </LinkButton>
        </Section>
      )}
      <Safety
        whom={{ public_id: person.id }}
        name={person.display_name}
        ground={contact?.status === "accepted" ? "pair" : "outside"}
        onBlocked={() => go(back)}
      />
    </div>
  );
}
