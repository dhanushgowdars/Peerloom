import { useState } from "react";
import { get, patch, remove } from "./api";
import { usePeople } from "./asking";
import { LeavingEffects } from "./person";
import type { Leaving, Space } from "./types";
import { Confirm, count, Empty, PageHead, Show } from "./ui";
import { PersonSwatch } from "./weave";

export function PeoplePage({ space, reload }: { space: Space; reload: () => Promise<void> }) {
  const people = usePeople(space);
  const [text, setText] = useState("");
  const organiser = space.my_role === "organiser";
  return (
    <>
      <PageHead
        title="People"
        aside={
          organiser && (
            <a className="btn main" href={`#/space/${space.id}/organise`}>
              Invite people
            </a>
          )
        }
      >
        <p className="soft">Everyone in {space.name}.</p>
      </PageHead>
      <Show of={people}>
        {(members) => {
          const found = members.filter((member) =>
            member.display_name.toLowerCase().includes(text.trim().toLowerCase()),
          );
          const organisers = members.filter((member) => member.role === "organiser").length;
          return (
            <>
              {members.length > 8 && (
                <label className="search">
                  Find by name
                  <input
                    type="search"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                </label>
              )}
              <p className="soft small-text" role="status">
                {count(found.length, "person", "people")}
              </p>
              {found.length ? (
                <ul className="people">
                  {found.map((member) => (
                    <li key={member.id}>
                      <a href={`#/space/${space.id}/people/${member.id}`}>
                        <PersonSwatch person={member} size={44} />
                        <span>
                          <b>{member.display_name}</b>
                          {(member.role === "organiser" ||
                            member.id === space.my_membership_id) && (
                            <small>
                              {[
                                member.role === "organiser" && "Organiser",
                                member.id === space.my_membership_id && "You",
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </small>
                          )}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title={`Nobody here has “${text.trim()}” in their name.`} />
              )}
              <Mine space={space} last={organiser && organisers === 1} reload={reload} />
            </>
          );
        }}
      </Show>
    </>
  );
}

function Mine(props: { space: Space; last: boolean; reload: () => Promise<void> }) {
  const { space, last, reload } = props;
  const path = `/spaces/${space.id}/members/${space.my_membership_id}`;
  return (
    <section className="quiet-section">
      <h2>My place here</h2>
      <div className="actions">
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
          kind="danger"
          open={`Leave ${space.name}`}
          title={`Leave ${space.name}?`}
          confirm={`Leave ${space.name}`}
          prepare={async () => (last ? null : get<Leaving>(`${path}/leaving-preview`))}
          impossible={() => last}
          body={(found) =>
            !found ? (
              <p>
                You are the only organiser, so you cannot leave yet. Open the page of someone who
                agrees to look after this space, and press “Make … an organiser”. Then leave.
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
      </div>
    </section>
  );
}
