// People from outside my communities, who switched discovery on as I did.
import { useMemo } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpaces } from "../../app/space";
import type { Contact, Discovery, Found, PublicPerson, Scope } from "../../contracts";
import { type Refusal, withQuery } from "../../lib/api";
import { useAll, useData, useLists } from "../../lib/data";
import { firstName } from "../../lib/names";
import type { SkillRef } from "../../types";
import {
  Button,
  Combobox,
  EmptyState,
  ErrorState,
  Icon,
  LinkButton,
  Section,
  Select,
  Skeleton,
} from "../../ui";
import { Choices, choose, useKind } from "./choices";
import { skillOptions } from "./community";
import {
  AskToConnect,
  Connected,
  ContactActions,
  OtherContacts,
  ReceivedContacts,
  useConnected,
  useContacts,
} from "./contacts";
import { Explorer, Frame } from "./explorer";
import { CONTACT_KIND, type Fit, fromFound, placeName } from "./fit";
import "./beyond.css";

export const SCOPES: Record<Scope, { name: string; where: string }> = {
  worldwide: { name: "Worldwide", where: "anywhere" },
  country: { name: "My country", where: "in your country" },
  city: { name: "My city", where: "in your city" },
  institution: { name: "My institution", where: "at your institution" },
  department: { name: "My department", where: "in your department" },
};

export function Beyond() {
  const discovery = useData<Discovery>("/me/discovery");
  const contacts = useContacts();
  const { pairs, space } = useSpaces();
  const { user } = useMe();
  const links = useLinks();
  const items = contacts.data?.items ?? [];
  const mine = discovery.data;
  if (!mine)
    return discovery.error ? (
      <ErrorState error={discovery.error} retry={discovery.reload} />
    ) : (
      <Skeleton shape="page" times={2} />
    );
  return (
    <>
      <ReceivedContacts items={items} zone={user.time_zone} />
      {!mine.available ? <Off /> : mine.on ? <Search mine={mine} /> : <Closed mine={mine} />}
      <OtherContacts items={items} zone={user.time_zone} />
      <Connected pairs={pairs.data?.items ?? []} />
      {!space && (
        <Section title="Or start in a community">
          <p>
            In a community you see each other’s skills and free time without any of this.
          </p>
          <LinkButton look="soft" icon="people" href={links.communities}>
            Join or start a community
          </LinkButton>
        </Section>
      )}
    </>
  );
}

export function Off() {
  const links = useLinks();
  const { space } = useSpaces();
  return (
    <EmptyState
      title="This Peerloom stays inside its communities"
      action={
        <LinkButton href={space ? links.discover() : links.communities}>
          {space ? `Find people in ${placeName(space.name)}` : "Join a community"}
        </LinkButton>
      }
    >
      Finding people beyond them is not offered on this server.
    </EmptyState>
  );
}

/** Before anyone can be found: exactly what strangers would and would not see. */
export function Closed({ mine }: { mine: Discovery }) {
  const links = useLinks();
  const { user } = useMe();
  return (
    <section className="discover-closed">
      <div>
        <h2>Meet people from other places</h2>
        <p>
          It works both ways: you see others once they can see you. Nobody outside your communities
          can find you now.
        </p>
        <LinkButton look="butter" icon="eye" href={links.settings("privacy")}>
          Choose what to show
        </LinkButton>
        {user.is_sample && (
          <p className="discover-closed-note">
            This is a shared sample account, so it cannot be switched on here. Try it as a guest,
            or create an account.
          </p>
        )}
      </div>
      <div className="discover-closed-lists">
        <div>
          <h3>
            <Icon name="eye" /> They would see
          </h3>
          <ul>
            <li>The name “{mine.public_name || user.display_name}”, or another that you choose</li>
            <li>The skills that you pick, with your levels</li>
            <li>Only if you switch each on: languages, country, city, institution, department</li>
            <li>Rough times, such as “Tuesday evening”, if you add them</li>
          </ul>
        </div>
        <div>
          <h3>
            <Icon name="lock" /> They would never see
          </h3>
          <ul>
            <li>Your email or your communities</li>
            <li>Your exact free time, goals and sessions</li>
            <li>Your points, your streak, or when you were last here</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function Search({ mine }: { mine: Discovery }) {
  const links = useLinks();
  const { query } = useRoute();
  const { space } = useSpaces();
  const lists = useLists();
  const kind = useKind();
  const asked = query.get("scope");
  const scope = (asked && asked in SCOPES ? asked : "worldwide") as Scope;
  const skill = query.get("skill") ?? "";
  const language = query.get("language") ?? "";
  const page = Math.min(5, Math.max(1, Number(query.get("page")) || 1));
  const found = useData<Found>(
    withQuery("/discover", {
      scope,
      relationship: kind,
      skill_id: skill,
      language,
      page: page > 1 ? page : null,
    }),
  );
  const contacts = useContacts();
  // Only skills of the shared list can be searched for. Those of one community cannot.
  const skills = useAll<SkillRef & { shared: boolean }>(space ? `${space.api}/skills` : null);
  const options = useMemo(
    () =>
      skillOptions(
        mine.skills.filter((one) => one.direction === "learn").map((one) => one.skill),
        skills.data?.filter((one) => one.shared) ?? mine.skills.map((one) => one.skill),
      ),
    [mine, skills.data],
  );
  const languages = (lists.data?.languages ?? []).map((one) => ({
    value: one.code,
    label: one.name,
  }));
  const used = [skill, language, scope !== "worldwide"].filter(Boolean).length;
  const items = found.data?.items ?? [];
  const choices = (
    <Choices beyond used={used} noView={found.data ? !items.length : Boolean(found.error)}>
      <Select
        label="Where"
        hideLabel
        value={scope}
        options={Object.entries(SCOPES).map(([value, { name }]) => ({ value, label: name }))}
        onChange={(event) =>
          choose({ scope: event.target.value === "worldwide" ? null : event.target.value })
        }
      />
      <Combobox
        label="Skill"
        hideLabel
        optional
        placeholder="Any skill"
        options={options}
        value={options.find((one) => one.value === skill) ?? null}
        onChange={(next) => choose({ skill: next?.value })}
      />
      <Combobox
        label="Language"
        hideLabel
        optional
        placeholder="Any language"
        options={lists.data ? languages : undefined}
        value={languages.find((one) => one.value === language) ?? null}
        onChange={(next) => choose({ language: next?.value })}
      />
    </Choices>
  );
  if (found.error && !found.data)
    return (
      <Frame head={choices}>
        <SearchRefused error={found.error} retry={found.reload} />
      </Frame>
    );
  if (!found.data)
    return (
      <Frame head={choices}>
        <Skeleton shape="page" times={2} />
      </Frame>
    );
  const { more, wider, pool_limited, time_zone } = found.data;
  if (!items.length)
    return (
      <Frame head={choices}>
        <EmptyState
          title={page > 1 ? "Nobody more" : `Nobody ${SCOPES[scope].where} fits yet`}
          action={
            page > 1 ? (
              <Button onClick={() => setQuery({ page: null })}>Back to the first people</Button>
            ) : wider ? (
              <Button
                icon="globe"
                onClick={() => choose({ scope: wider === "worldwide" ? null : wider })}
              >
                Look {SCOPES[wider].where}
              </Button>
            ) : used || kind !== "any" ? (
              <Button
                onClick={() => choose({ scope: null, skill: null, language: null, kind: null })}
              >
                Clear every filter
              </Button>
            ) : (
              <LinkButton href={links.settings("privacy")}>Publish another skill</LinkButton>
            )
          }
        >
          {wider
            ? `There are people ${SCOPES[wider].where}. The search does not widen by itself.`
            : "People are found by the skills that you both publish."}
        </EmptyState>
      </Frame>
    );
  return (
    <Frame head={choices}>
      <Explorer
        fits={fromFound(items)}
        mine={mine.skills}
        zone={time_zone}
        actions={(fit) => <ContactOrAsk fit={fit} known={contacts.data?.items} />}
        foot={
          <div className="discover-notes">
            {pool_limited && (
              <p>
                <Icon name="info" />
                <span>More people fit than could be compared. This is a selection of them.</span>
              </p>
            )}
            <p>
              <Icon name="shield" />
              <span>
                Nobody checks what people write here, such as their institution. What others see of
                you is in <a href={links.settings("privacy")}>your privacy settings</a>.
              </span>
            </p>
            {(more || page > 1) && (
              <nav className="discover-pages" aria-label="More people">
                <Button
                  look="soft"
                  icon="left"
                  disabled={page === 1}
                  onClick={() => setQuery({ who: null, page: page > 2 ? String(page - 1) : null })}
                >
                  Back
                </Button>
                <Button
                  look="soft"
                  disabled={!more || page === 5}
                  onClick={() => setQuery({ who: null, page: String(page + 1) })}
                >
                  More people
                </Button>
              </nav>
            )}
          </div>
        }
      />
    </Frame>
  );
}

function ContactOrAsk({ fit, known }: { fit: Fit; known?: Contact[] }) {
  const links = useLinks();
  const { pairs } = useSpaces();
  const { id, display_name } = fit.person;
  const name = firstName(display_name);
  // The search also finds people that I am connected with, and only their own page says so.
  const page = useData<PublicPerson>(pairs.data?.items.length ? `/discover/${id}` : null);
  const connected = useConnected(page.data?.contact);
  const contact = connected
    ? page.data?.contact
    : known?.find((one) => one.status === "pending" && one.person.id === id);
  return (
    <>
      {contact ? (
        <>
          <p className="discover-state">
            {connected
              ? `You and ${name} are connected.`
              : contact.i_sent
                ? `You asked ${name}. They have not answered yet.`
                : `${name} asks to connect with you.`}
          </p>
          <ContactActions contact={contact} ground="field" />
        </>
      ) : (
        <AskToConnect person={fit.person} skill={fit.wanted} kind={CONTACT_KIND[fit.kind]} />
      )}
      <div className="discover-side">
        <LinkButton look="text" icon="person" href={links.found(id)}>
          See what {name} shows
        </LinkButton>
      </div>
    </>
  );
}

/** Why a search was refused, and what to do about it. */
function SearchRefused({ error, retry }: { error: Refusal; retry: () => Promise<void> }) {
  const links = useLinks();
  if (error.code === "discovery_off") return <Off />;
  if (error.code === "show_first" || error.code === "discovery_closed")
    return (
      <EmptyState
        title={error.code === "show_first" ? "Show yours first" : "You are not in discovery now"}
        action={
          <LinkButton icon="eye" href={links.settings("privacy")}>
            Choose what to show
          </LinkButton>
        }
      >
        <p>{error.message}. You can search only by what you show to others too.</p>
        {error.code === "show_first" && (
          <Button look="text" onClick={() => choose({ scope: null, language: null })}>
            Search without it
          </Button>
        )}
      </EmptyState>
    );
  return <ErrorState error={error} retry={retry} />;
}
