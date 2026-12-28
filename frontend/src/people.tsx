import { useState } from "react";
import { get, patch, post, remove } from "./api";
import { usePeople } from "./asking";
import type { HeldSkill, Invite, Leaving, Member, Space } from "./types";
import { Act, Confirm, count, Form, LEVELS, Show, useLoad, When } from "./ui";

function LeavingEffects({ found }: { found: Leaving }) {
  return (
    <ul>
      <li>{count(found.sessions_cancelled, "coming session")} cancelled</li>
      <li>{count(found.seats_given_up, "seat")} given up</li>
      <li>{count(found.requests_closed, "request")} closed</li>
      <li>{count(found.people_affected, "other person", "other people")} affected</li>
    </ul>
  );
}

export function PeoplePage({ space, reload }: { space: Space; reload: () => Promise<void> }) {
  const people = usePeople(space);
  const organiser = space.my_role === "organiser";
  return (
    <>
      <h2>People</h2>
      <Show of={people}>
        {(members) => {
          const organisers = members.filter((member) => member.role === "organiser").length;
          return (
            <>
              <ul>
                {members.map((member) => (
                  <PersonRow
                    key={member.id}
                    space={space}
                    member={member as Member}
                    reload={people.reload}
                  />
                ))}
              </ul>
              <Mine space={space} last={organiser && organisers === 1} reload={reload} />
            </>
          );
        }}
      </Show>
      {organiser && <Organise space={space} reload={reload} />}
    </>
  );
}

function PersonRow(props: { space: Space; member: Member; reload: () => Promise<void> }) {
  const { space, member, reload } = props;
  const [open, setOpen] = useState(false);
  const path = `/spaces/${space.id}/members/${member.id}`;
  const me = member.id === space.my_membership_id;
  return (
    <li>
      {member.display_name} ({member.role}
      {me && ", you"}){" "}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Skills of {member.display_name}
      </button>
      {space.my_role === "organiser" && !me && (
        <>
          <Act
            act={() =>
              patch(path, { role: member.role === "member" ? "organiser" : "member" }).then(reload)
            }
          >
            Make {member.display_name} {member.role === "member" ? "an organiser" : "a member"}
          </Act>
          <Confirm
            open={`Remove ${member.display_name}`}
            title={`Remove ${member.display_name}?`}
            confirm={`Remove ${member.display_name}`}
            prepare={() => get<Leaving>(`${path}/leaving-preview`)}
            body={(found) => (
              <>
                <p>
                  The skills, goals and free time of {member.display_name} in this space will be
                  deleted. This cannot be undone. To return, they need a new invite.
                </p>
                <LeavingEffects found={found} />
              </>
            )}
            act={() => remove(path).then(reload)}
          />
        </>
      )}
      {open && <PersonSkills path={path} />}
    </li>
  );
}

function PersonSkills({ path }: { path: string }) {
  const person = useLoad(() => get<{ skills: HeldSkill[] }>(path), [path]);
  return (
    <Show of={person}>
      {({ skills }) =>
        skills.length ? (
          <ul>
            {skills.map((held) => (
              <li key={held.skill.id}>
                {held.direction === "teach" ? "Teaches" : "Wants to learn"} {held.skill.name}. Says
                their level is: {LEVELS[held.level]}.
              </li>
            ))}
          </ul>
        ) : (
          <p>No skills listed.</p>
        )
      }
    </Show>
  );
}

function Mine(props: { space: Space; last: boolean; reload: () => Promise<void> }) {
  const { space, last, reload } = props;
  const path = `/spaces/${space.id}/members/${space.my_membership_id}`;
  return (
    <>
      <h2>My place here</h2>
      {space.my_role === "organiser" && (
        <Confirm
          open="Stop being an organiser"
          title="Stop being an organiser?"
          confirm="Stop being an organiser"
          prepare={async () => null}
          impossible={() => last}
          body={() =>
            last ? (
              <p>You are the only organiser. Make someone else an organiser first.</p>
            ) : (
              <p>
                You will no longer see invites or skill gaps, or manage members. Another organiser
                would have to restore it.
              </p>
            )
          }
          act={() => patch(path, { role: "member" }).then(reload)}
        />
      )}
      <Confirm
        open={`Leave ${space.name}`}
        title={`Leave ${space.name}?`}
        confirm={`Leave ${space.name}`}
        prepare={async () => (last ? null : get<Leaving>(`${path}/leaving-preview`))}
        impossible={() => last}
        body={(found) =>
          !found ? (
            <p>
              You are the only organiser, so you cannot leave yet. In the list of people, press
              “Make … an organiser” beside someone who agrees to look after this space. Then leave.
            </p>
          ) : (
            <>
              <p>
                Your skills, goals and free time in this space will be deleted, and this cannot be
                undone. Other spaces are not affected. You need an invite to return.
              </p>
              <LeavingEffects found={found} />
            </>
          )
        }
        act={async () => {
          await remove(path);
          location.hash = "#/";
        }}
      />
    </>
  );
}

function Organise({ space, reload }: { space: Space; reload: () => Promise<void> }) {
  const base = `/spaces/${space.id}`;
  const invites = useLoad(() => get<{ items: Invite[] }>(`${base}/invites`), [base]);
  const gaps = useLoad(
    () =>
      get<{ items: { skill_id: string; name: string; wanted: number; offered: number }[] }>(
        `${base}/organiser/gaps`,
      ),
    [base],
  );
  const unanswered = useLoad(
    () =>
      get<{ items: { skill_id: string; name: string; waiting: number; expired: number }[] }>(
        `${base}/organiser/unanswered`,
      ),
    [base],
  );
  const [code, setCode] = useState("");
  return (
    <>
      <h2>Invites</h2>
      <Act
        act={async () => {
          setCode((await post<{ code: string }>(`${base}/invites`, {})).code);
          await invites.reload();
        }}
      >
        Create an invite
      </Act>
      {code && (
        <p role="status">
          Share this code now. It is shown only once: <code>{code}</code>
        </p>
      )}
      <Show of={invites}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((invite) => (
                <li key={invite.id}>
                  Used {invite.use_count} of {invite.max_uses} times. Works until{" "}
                  <When from={invite.expires_at} />.{" "}
                  <Confirm
                    open="Cancel invite"
                    title="Cancel this invite?"
                    confirm="Cancel this invite"
                    prepare={async () => null}
                    body={() => <p>Its code will stop working for everyone who has it.</p>}
                    act={() => remove(`${base}/invites/${invite.id}`).then(invites.reload)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p>No invites are open.</p>
          )
        }
      </Show>
      <h2>Skills wanted and offered</h2>
      <Show of={gaps}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((item) => (
                <li key={item.skill_id}>
                  {item.name}: wanted by {item.wanted}, offered by {item.offered}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nobody has listed a skill yet.</p>
          )
        }
      </Show>
      <h2>Requests without an answer</h2>
      <p>Counts only. Nobody can see who asked, or what was written.</p>
      <Show of={unanswered}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((item) => (
                <li key={item.skill_id}>
                  {item.name}: {item.waiting} waiting, {item.expired} ended without an answer
                </li>
              ))}
            </ul>
          ) : (
            <p>None.</p>
          )
        }
      </Show>
      <h2>This space</h2>
      <Form
        label="Rename"
        keep
        submit={(v) => patch(base, { name: v.text("name") }).then(reload)}
      >
        <label>
          Name <input name="name" required maxLength={80} defaultValue={space.name} />
        </label>
      </Form>
      <Form
        label="Add to the skill list"
        submit={(v) => post(`${base}/skills`, { name: v.text("skill"), area: v.text("area") })}
      >
        <label>
          New skill <input name="skill" required maxLength={80} />
        </label>
        <label>
          Area, such as Languages <input name="area" required maxLength={80} />
        </label>
      </Form>
    </>
  );
}
