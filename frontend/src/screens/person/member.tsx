// Someone in this space, or my partner in a pair, or myself as others see me.
import { go } from "../../app/routes";
import { type Place, useLinks } from "../../app/space";
import type { About, LearnerProfile } from "../../contracts";
import { useData, useLists } from "../../lib/data";
import { firstName, listOf, nameIn } from "../../lib/names";
import { zoneName } from "../../lib/time";
import type { HeldSkill, Member, MySkill, Path, Suggestions } from "../../types";
import {
  type IconName,
  LinkButton,
  Place as Where,
  Portrait,
  Reasons,
  Section,
  Show,
} from "../../ui";
import { fromSuggestions, givesOf, placeName } from "../discover/fit";
import { Facts, Hero } from "./hero";
import { Gone } from "./gone";
import { History } from "./history";
import { Manage } from "./manage";
import { Safety } from "./safety";
import { Skills } from "./skills";
import { Trace } from "./trace";

type Profile = Member & { skills: HeldSkill[]; about?: About | null };

export function MemberPage({ space, id }: { space: Place; id: string }) {
  const links = useLinks();
  const person = useData<Profile>(`${space.api}/members/${id}`);
  if (person.error?.status === 404 && !person.data)
    return (
      <Gone text="They may have left, or the address is not right.">
        <LinkButton href={links.discover()}>See who fits you</LinkButton>
      </Gone>
    );
  return (
    <Show of={person}>
      {(data) =>
        id === space.my_membership_id ? (
          <Myself space={space} person={data} />
        ) : (
          <Other space={space} person={data} />
        )
      }
    </Show>
  );
}

const roleOf = (space: Place, person: Member) =>
  space.isPair
    ? space.ended
      ? "Your private space has ended"
      : "In a private space with you"
    : `${person.role === "organiser" ? "Organiser" : "Member"} of ${placeName(space.name)}`;

function Other({ space, person }: { space: Place; person: Profile }) {
  const links = useLinks();
  const found = useData<Suggestions>(`${space.api}/suggestions?relationship=any&limit=100`);
  const held = useData<{ items: MySkill[] }>(`${space.api}/me/skills`);
  const path = useData<Path>(`${space.api}/graph/path?to=${person.id}`);
  const name = firstName(person.display_name);
  const fits = fromSuggestions(found.data?.items ?? []).filter((one) => one.person.id === person.id);
  const fit = fits[0];
  const mine = held.data?.items ?? [];
  const of = (skill: string, way: "teach" | "learn") =>
    mine.find((one) => one.skill.id === skill && one.direction === way);
  const open = person.skills.filter((one) => one.direction === "teach" && one.open_to_requests);
  const canAsk = !space.ended;
  const ready = Boolean(found.data ?? found.error);

  return (
    <div className="person">
      <Hero
        person={person}
        role={roleOf(space, person)}
        back={
          space.isPair
            ? { href: links.home, label: "Your space" }
            : { href: links.discover(), label: "Discover" }
        }
        fit={fit}
        text={
          space.ended
            ? "This private space has ended. You can still read what is here."
            : ready &&
              (open.length
                ? `${name} is not suggested for what you want to learn now. You can still ask about ${listOf(open.slice(0, 3).map((one) => one.skill.name))}.`
                : `${name} is not taking requests to teach now.`)
        }
      >
        {canAsk && fit && (
          <LinkButton
            look="butter"
            icon="calendar"
            href={links.ask(person.id, {
              skill: fit.taught.id,
              kind: fit.kind === "together" ? "together" : "learn",
            })}
          >
            Find a time with {name}
          </LinkButton>
        )}
        {canAsk && fit?.kind === "mentor" && givesOf(fit).length > 0 && (
          <LinkButton
            look="clear"
            icon="swap"
            href={links.ask(person.id, { skill: fit.taught.id, kind: "swap" })}
          >
            Propose a swap
          </LinkButton>
        )}
        {canAsk && ready && !fit && open[0] && (
          <LinkButton
            look="butter"
            icon="calendar"
            href={links.ask(person.id, { skill: open[0].skill.id, kind: "learn" })}
          >
            Ask about {open[0].skill.name}
          </LinkButton>
        )}
      </Hero>

      <div className="person-cols">
        {fit && (
          <Section title="Why you fit">
            <Reasons
              wide
              reasons={fit.reasons}
              warnings={fit.warnings}
              name={person.display_name}
              zone={found.data?.time_zone}
            />
          </Section>
        )}
        <AboutThem space={space} person={person} name={name} />
      </div>

      <Skills
        skills={person.skills}
        act={(one) => {
          if (one.direction === "teach")
            return !one.open_to_requests ? (
              <span className="soft">Not taking requests</span>
            ) : (
              canAsk && (
                <LinkButton
                  look="soft"
                  size="s"
                  href={links.ask(person.id, { skill: one.skill.id, kind: "learn" })}
                >
                  Learn this<span className="unseen"> from {name}: {one.skill.name}</span>
                </LinkButton>
              )
            );
          const learning = of(one.skill.id, "learn");
          if (canAsk && learning && (space.isPair || (learning.study_together && one.study_together)))
            return (
              <LinkButton
                look="soft"
                size="s"
                href={links.ask(person.id, { skill: one.skill.id, kind: "together" })}
              >
                Learn together<span className="unseen"> with {name}: {one.skill.name}</span>
              </LinkButton>
            );
          return of(one.skill.id, "teach") ? (
            <span className="soft">You teach this. {name} can ask you.</span>
          ) : null;
        }}
      />

      <Section title="How you are connected">
        <Show of={path} small>
          {(chain) =>
            chain.connected && chain.nodes.length > 1 ? (
              <Trace path={chain} here={person.id} />
            ) : (
              <p className="soft">There is no chain of skills between you yet.</p>
            )
          }
        </Show>
      </Section>

      <History space={space} id={person.id} name={person.display_name} />
      {space.isOrganiser && !space.isPair && <Manage space={space} person={person} />}
      <Safety
        whom={{ space_id: space.id, membership_id: person.id }}
        name={person.display_name}
        ground={space.isPair ? "pair" : "community"}
        onBlocked={async () => {
          // Leaving while this is read again would keep the old answer, with the blocked person.
          await found.reload();
          go(space.isPair ? links.home : links.discover());
        }}
      />
    </div>
  );
}

/** What they chose to show to the members of their communities. */
function AboutThem({ space, person, name }: { space: Place; person: Profile; name: string }) {
  const lists = useLists();
  const about = person.about;
  if (!about)
    return (
      <Section title={`About ${name}`}>
        <p className="soft">
          {name} has not added more about themselves, or keeps it private.
        </p>
      </Section>
    );
  const items: [IconName, string, React.ReactNode][] = [];
  if (about.languages.length)
    items.push([
      "languages",
      "Speaks",
      listOf(
        about.languages.map(
          (one) => `${nameIn(lists.data?.languages, one.code)} (${one.comfort})`,
        ),
      ),
    ]);
  if (about.city || about.country_code)
    items.push(["place", "Lives in", <Where key="place" city={about.city} country={about.country_code} />]);
  if (about.institution)
    items.push(["school", "Studies at", <>{about.institution} <span className="soft">(not checked)</span></>]);
  if (about.department)
    items.push([
      "learn",
      "Department",
      nameIn(lists.data?.departments, about.department) +
        (about.semester ? `, semester ${about.semester}` : ""),
    ]);
  if (about.interests.length)
    items.push([
      "star",
      "Interested in",
      listOf(about.interests.map((one) => nameIn(lists.data?.interests, one))),
    ]);
  if (about.meeting_preference)
    items.push([
      "people",
      "Likes to meet",
      about.meeting_preference === "online" ? "Online" : "In person",
    ]);
  items.push(["clock", "Time zone", zoneName(about.time_zone)]);
  return (
    <Section title={`About ${name}`}>
      <Facts items={items} />
      {!space.isPair && <p className="soft person-small">Only members of {placeName(space.name)} see this.</p>}
    </Section>
  );
}

function Myself({ space, person }: { space: Place; person: Profile }) {
  const links = useLinks();
  const profile = useData<LearnerProfile>("/me/learner-profile");
  return (
    <div className="person">
      <Hero
        mine
        person={person}
        role={space.isPair ? "You, in this private space" : roleOf(space, person)}
        back={{ href: links.home, label: "Home" }}
        text={`This is what ${space.isPair ? firstName(space.partner?.display_name ?? "your partner") : "others in this community"} can see of you.`}
        duo={
          <div className="person-alone">
            <Portrait of={person} shape="bare" size="fill" />
          </div>
        }
      >
        <LinkButton look="ink" icon="edit" href={links.profile}>
          Change my skills and time
        </LinkButton>
      </Hero>
      <Skills mine skills={person.skills} />
      {profile.data && !person.about && (
        <Section title="More about you">
          <p>
            {profile.data.show_in_communities
              ? "You have not added languages, a place or interests yet."
              : "Your languages, place and interests are hidden from your communities."}
          </p>
          <LinkButton look="soft" href={links.settings("privacy")}>
            Choose what others see
          </LinkButton>
        </Section>
      )}
      {person.about && <AboutThem space={space} person={person} name="you" />}
    </div>
  );
}
