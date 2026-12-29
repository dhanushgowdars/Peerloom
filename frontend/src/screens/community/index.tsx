// S/community is who is here. Organisers have three more parts: skills, invites and settings.
import { type ReactNode, useState } from "react";
import { go, replace, useRoute } from "../../app/routes";
import { useLinks, useSpace, useSpaces } from "../../app/space";
import { get, patch, remove } from "../../lib/api";
import { useAll } from "../../lib/data";
import { count, firstName, listOf } from "../../lib/names";
import type { Leaving, Member } from "../../types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Icon,
  LinkButton,
  Menu,
  PageHead,
  Portrait,
  say,
  Show,
  Skeleton,
  SkillTag,
  Tabs,
} from "../../ui";
import { Invites, Settings, Skills } from "./organise";
import { type Known, useKnown } from "./known";
import "./community.css";

type Part = "people" | "skills" | "invites" | "settings";
const shortName = (name: string) => name.replace(/^Sample: /, "");

export default function Community() {
  const space = useSpace();
  const links = useLinks();
  const { arg } = useRoute();
  const members = useAll<Member>(space.isPair ? null : `${space.api}/members`);
  const asked = arg === "organise" ? "skills" : arg; // The address of the earlier page
  const part = (["skills", "invites", "settings"].find((one) => one === asked) ??
    "people") as Part;
  if (space.isPair)
    return (
      <>
        <PageHead title={`You and ${space.partner?.display_name ?? "your partner"}`} />
        <EmptyState
          title="This is just the two of you"
          action={<LinkButton href={links.home}>Go to the home page</LinkButton>}
        >
          Nobody can be invited here, and nobody organises it.
        </EmptyState>
      </>
    );
  const people = <People members={members} />;
  return (
    <div className="community">
      <Head members={members.data} small={part !== "people"} />
      {!space.isOrganiser ? (
        arg && arg !== "people" ? (
          <EmptyState
            title="Only organisers can open this"
            action={<LinkButton href={links.community()}>See who is here</LinkButton>}
          />
        ) : (
          people
        )
      ) : (
        <Tabs<Part>
          label="Parts of the community"
          value={part}
          onChange={(next) => replace(links.community(next === "people" ? "" : next))}
          tabs={[
            { value: "people", label: "People", content: people },
            { value: "skills", label: "Skills", content: <Skills /> },
            { value: "invites", label: "Invites", content: <Invites /> },
            { value: "settings", label: "Settings", content: <Settings /> },
          ]}
        />
      )}
    </div>
  );
}

/** The name, and some of the people themselves. */
function Head({ members, small }: { members?: Member[]; small: boolean }) {
  const space = useSpace();
  const links = useLinks();
  const organisers = members?.filter((one) => one.role === "organiser") ?? [];
  const drawn = members?.filter((one) => one.portrait) ?? [];
  const others = organisers.filter((one) => one.id !== space.my_membership_id);
  const who = [
    ...others.map((one) => one.display_name),
    ...(space.isOrganiser ? [others.length ? "you" : "You"] : []),
  ];
  const text = members && (
    <p>
      {count(members.length, "person", "people")}.{" "}
      {who.length > 3
        ? `${count(who.length, "person", "people")} look after it.`
        : `${listOf(who)} ${who.length === 1 && !space.isOrganiser ? "looks" : "look"} after it.`}
    </p>
  );
  if (small)
    return (
      <header className="community-small">
        <h1>{shortName(space.name)}</h1>
      </header>
    );
  return (
    <header className={drawn.length ? "community-head has-crowd" : "community-head"}>
      <div>
        <h1>{shortName(space.name)}</h1>
        {text}
        {space.isOrganiser && (
          <LinkButton look="ink" icon="plus" href={links.community("invites")}>
            Invite people
          </LinkButton>
        )}
      </div>
      {drawn.length > 0 && (
        <div className="community-crowd" aria-hidden="true">
          {drawn.slice(0, 6).map((one) => (
            <Portrait key={one.id} of={one} size="fill" shape="bare" />
          ))}
        </div>
      )}
    </header>
  );
}

// --- People --------------------------------------------------------------------------------

const PAGE = 20;

function People({ members }: { members: ReturnType<typeof useAll<Member>> }) {
  const space = useSpace();
  const [words, setWords] = useState("");
  const [shown, setShown] = useState(PAGE);
  // The list of members has no skills, so they are read for those in view, and for everyone
  // once someone searches.
  const [searching, setSearching] = useState(false);
  const all = members.data ?? [];
  const known = useKnown(space.api, (searching ? all : all.slice(0, shown)).map((one) => one.id));
  const text = words.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(text);
  const found = !text
    ? all
    : all.filter(
        (one) =>
          matches(one.display_name) ||
          known.people.get(one.id)?.skills.some((held) => matches(held.skill.name)),
      );
  const reading = searching && Boolean(text) && all.some((one) => !known.people.has(one.id)) && !known.failed;
  return (
    <>
      <Show of={members} waiting={<Skeleton shape="row" times={5} />}>
        {() => (
          <>
            {all.length > 1 && (
              <div className="community-find">
                <label>
                  <span className="unseen">Find by name or skill</span>
                  <Icon name="find" />
                  <input
                    type="search"
                    placeholder="Find by name or skill"
                    value={words}
                    onFocus={() => setSearching(true)}
                    onChange={(event) => {
                      setWords(event.target.value);
                      setShown(PAGE);
                    }}
                  />
                </label>
                <p role="status" className="soft">
                  {!text
                    ? "Levels and skills are what people say of themselves."
                    : reading
                      ? "Looking through everyone’s skills…"
                      : count(found.length, "person", "people")}
                </p>
              </div>
            )}
            {found.length > 0 && (
              <ul className="community-people" aria-label="People">
                {found.slice(0, shown).map((one) => (
                  <PersonRow
                    key={one.id}
                    member={one}
                    known={known.people.get(one.id)}
                    failed={known.failed}
                    text={text}
                  />
                ))}
              </ul>
            )}
            {found.length > shown && (
              <Button look="soft" onClick={() => setShown(shown + PAGE)}>
                Show {Math.min(PAGE, found.length - shown)} more
              </Button>
            )}
            {!found.length && !reading && (
              <EmptyState
                small
                title={`Nobody here matches “${words.trim()}”`}
                action={
                  <Button look="soft" onClick={() => setWords("")}>
                    Show everyone
                  </Button>
                }
              />
            )}
            {all.length === 1 && (
              <EmptyState
                title="You are the first one here"
                action={
                  space.isOrganiser && (
                    <LinkButton href={`#/space/${space.id}/community/invites`}>
                      Create an invite
                    </LinkButton>
                  )
                }
              >
                Two people are enough to begin.
              </EmptyState>
            )}
            <MyPlace members={all} />
          </>
        )}
      </Show>
    </>
  );
}

function PersonRow(props: { member: Member; known?: Known; failed: boolean; text: string }) {
  const { member, known, failed, text } = props;
  const space = useSpace();
  const links = useLinks();
  const me = member.id === space.my_membership_id;
  const side = (way: "teach" | "learn") => {
    const held = known?.skills.filter((one) => one.direction === way) ?? [];
    // What was searched for comes first.
    const first = (name: string) => Number(Boolean(text) && name.toLowerCase().includes(text));
    held.sort((a, b) => first(b.skill.name) - first(a.skill.name));
    return (
      <div className="community-skills">
        {held.length > 0 && (
          <span className="community-way">{way === "teach" ? "Teaches" : "Learns"}</span>
        )}
        {held.slice(0, 3).map((one) => (
          <SkillTag key={one.skill.id} way={way}>
            {one.skill.name}
          </SkillTag>
        ))}
        {held.length > 3 && <small>and {held.length - 3} more</small>}
      </div>
    );
  };
  return (
    <li>
      <a href={me ? links.profile : links.person(member.id)} className="community-person">
        <Portrait of={member} size="fill" />
        <span>
          <b>{member.display_name}</b>
          {(me || member.role === "organiser") && (
            <span>
              {me && <Badge tone="ink">You</Badge>}
              {member.role === "organiser" && <Badge>Organiser</Badge>}
            </span>
          )}
        </span>
      </a>
      {known ? (
        known.skills.length ? (
          <>
            {side("teach")}
            {side("learn")}
          </>
        ) : (
          <p className="community-none soft">No skills yet</p>
        )
      ) : (
        <p className="community-none soft">{failed ? "Skills could not be loaded" : ""}</p>
      )}
      {space.isOrganiser && !me && <Manage member={member} />}
    </li>
  );
}

export function Effects({ found }: { found: Leaving }) {
  const words = [
    found.sessions_cancelled &&
      `${count(found.sessions_cancelled, "coming session")} will be cancelled`,
    found.seats_given_up && `${count(found.seats_given_up, "seat")} will be given up`,
    found.requests_closed && `${count(found.requests_closed, "waiting request")} will be closed`,
    found.people_affected &&
      `${count(found.people_affected, "other person is", "other people are")} affected`,
  ].filter(Boolean);
  if (!words.length) return <p>No session, request or other person is affected.</p>;
  return (
    <ul className="community-effects">
      {words.map((one) => (
        <li key={String(one)}>{one}</li>
      ))}
    </ul>
  );
}

/** What an organiser can do about one person. */
function Manage({ member }: { member: Member }) {
  const space = useSpace();
  const path = `${space.api}/members/${member.id}`;
  const { display_name: name } = member;
  const organiser = member.role === "organiser";
  return (
    <ConfirmDialog
      title={organiser ? `Make ${name} a member again?` : `Make ${name} an organiser?`}
      harmless
      body={() =>
        organiser ? (
          <p>They will no longer see invites and skills that are missing, or manage members.</p>
        ) : (
          <p>
            They can then invite and remove people, change the name, and make others an organiser,
            as you can.
          </p>
        )
      }
      confirm={organiser ? "Make a member" : "Make an organiser"}
      act={async () => {
        await patch(path, { role: organiser ? "member" : "organiser" });
        say(organiser ? `${name} is a member now.` : `${name} is an organiser now.`);
      }}
      open={(change) => (
        <ConfirmDialog
          title={`Remove ${name}?`}
          prepare={() => get<Leaving>(`${path}/leaving-preview`)}
          body={(found) => (
            <>
              <p>
                Their skills, goals and free time in this community will be deleted. This cannot be
                undone. They need a new invite to return.
              </p>
              <Effects found={found} />
            </>
          )}
          confirm={`Remove ${firstName(name)}`}
          act={async () => {
            await remove(path);
            say(`${name} was removed.`);
          }}
          open={(start) => (
            <Menu
              trigger={
                <IconButton
                  icon="more"
                  label={`Manage ${name}`}
                  className="community-manage"
                />
              }
              items={[
                {
                  label: organiser ? "Make a member again" : "Make an organiser",
                  icon: "organise",
                  act: change,
                },
                "line",
                {
                  label: "Remove from the community",
                  icon: "trash",
                  danger: true,
                  act: start,
                },
              ]}
            />
          )}
        />
      )}
    />
  );
}

/** Leaving, and giving up the role of an organiser. */
function MyPlace({ members }: { members: Member[] }) {
  const space = useSpace();
  const { spaces } = useSpaces();
  const path = `${space.api}/members/${space.my_membership_id}`;
  const last =
    space.isOrganiser && members.filter((one) => one.role === "organiser").length === 1;
  const name = shortName(space.name);
  const only: ReactNode =
    members.length === 1 ? (
      <p>
        You are the only one here, so you cannot leave it empty. It closes if you delete your
        account.
      </p>
    ) : (
      <p>
        You are the only organiser. Choose someone who agrees to look after {name}, open the menu
        beside their name, and make them an organiser first.
      </p>
    );
  return (
    <section className="community-mine">
      <div>
        <h2>Your place here</h2>
        <p className="soft">
          {space.isOrganiser ? "You are an organiser." : "You are a member."} Other communities are
          not affected by what you change here.
        </p>
      </div>
      <div>
        {space.isOrganiser && (
          <ConfirmDialog
            open={(start) => (
              <Button look="soft" onClick={start}>
                Stop being an organiser
              </Button>
            )}
            title={last ? "You cannot stop yet" : "Stop being an organiser?"}
            impossible={() => last}
            body={() =>
              last ? (
                only
              ) : (
                <p>
                  You will no longer see invites and skills that are missing, or manage members.
                  Another organiser would have to restore it.
                </p>
              )
            }
            confirm="Stop being an organiser"
            act={async () => {
              await patch(path, { role: "member" });
              await spaces.reload();
              say("You are a member now.");
            }}
          />
        )}
        <ConfirmDialog
          open={(start, busy) => (
            <Button look="soft" busy={busy} onClick={start}>
              Leave {name}
            </Button>
          )}
          title={last ? "You cannot leave yet" : `Leave ${name}?`}
          prepare={async () => (last ? null : get<Leaving>(`${path}/leaving-preview`))}
          impossible={() => last}
          body={(found) =>
            found ? (
              <>
                <p>
                  Your skills, goals and free time in this community will be deleted. This cannot be
                  undone. You need an invite to return.
                </p>
                <Effects found={found} />
              </>
            ) : (
              only
            )
          }
          confirm="Leave"
          act={async () => {
            await remove(path);
            say(`You left ${name}.`);
            go("#/");
          }}
        />
      </div>
    </section>
  );
}
