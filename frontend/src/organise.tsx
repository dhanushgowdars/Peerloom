import { useState } from "react";
import { get, patch, post, Refusal, remove } from "./api";
import type { Invite, Space } from "./types";
import { Act, Confirm, count, Empty, Form, PageHead, say, Show, useLoad, When } from "./ui";

export function OrganisePage({ space, reload }: { space: Space; reload: () => Promise<void> }) {
  return (
    <>
      <PageHead title="Organise">
        <p className="soft">Only organisers see this page. It shows counts, never who asked.</p>
      </PageHead>
      <Invites space={space} />
      <Balance space={space} />
      <Unanswered space={space} />
      <div className="two-ways">
        <section>
          <h2>Name of this space</h2>
          <Form
            label="Rename"
            kind="quiet"
            keep
            done="Space renamed."
            submit={(v) => patch(`/spaces/${space.id}`, { name: v.text("name") }).then(reload)}
          >
            <label>
              Name
              <input name="name" required maxLength={80} defaultValue={space.name} />
            </label>
          </Form>
        </section>
        <section>
          <h2>A skill that is missing</h2>
          <Form
            label="Add to the skill list"
            kind="quiet"
            done="Skill added to the list."
            submit={(v) =>
              post(`/spaces/${space.id}/skills`, { name: v.text("skill"), area: v.text("area") })
            }
          >
            <label>
              New skill
              <input name="skill" required maxLength={80} />
            </label>
            <label>
              Area, such as Languages
              <input name="area" required maxLength={80} />
            </label>
          </Form>
        </section>
      </div>
    </>
  );
}

function Invites({ space }: { space: Space }) {
  const path = `/spaces/${space.id}/invites`;
  const invites = useLoad(() => get<{ items: Invite[] }>(path), [path]);
  const [code, setCode] = useState("");
  const copy = (text: string, what: string) => async () => {
    await navigator.clipboard.writeText(text).catch(() => {
      throw new Refusal(0, "copy", "This browser did not allow it. Select the code instead.");
    });
    say(`${what} copied.`);
  };
  return (
    <section>
      <h2>Invites</h2>
      <Act
        kind="main"
        icon="plus"
        act={async () => {
          setCode((await post<{ code: string }>(path, {})).code);
          await invites.reload();
        }}
      >
        Create an invite
      </Act>
      {code && (
        <div className="invite-code" role="status">
          <p>Share this code now. It is shown only once.</p>
          <code>{code}</code>
          {/* Browsers allow copying only on a secure address. */}
          {window.isSecureContext && (
            <div className="actions">
              <Act small icon="copy" act={copy(code, "Code")}>
                Copy the code
              </Act>
              <Act
                small
                icon="link"
                act={copy(`${location.origin}${location.pathname}#/join/${code}`, "Link")}
              >
                Copy a link with the code
              </Act>
            </div>
          )}
        </div>
      )}
      <Show of={invites}>
        {({ items }) =>
          items.length ? (
            <ul className="rows">
              {items.map((invite) => (
                <li key={invite.id} className="invite-row">
                  <span>
                    Used {invite.use_count} of {count(invite.max_uses, "time")}. Works until{" "}
                    <When from={invite.expires_at} />.
                  </span>
                  <Confirm
                    small
                    open="Cancel invite"
                    title="Cancel this invite?"
                    confirm="Cancel this invite"
                    prepare={async () => null}
                    body={() => <p>Its code will stop working for everyone who has it.</p>}
                    act={() => remove(`${path}/${invite.id}`).then(invites.reload)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No invites are open." />
          )
        }
      </Show>
    </section>
  );
}

const FEW = 12;

/** Wanted on one side and offered on the other, so that a gap can be seen at once. */
function Balance({ space }: { space: Space }) {
  const [everything, setEverything] = useState(false);
  const gaps = useLoad(
    () =>
      get<{ items: { skill_id: string; name: string; wanted: number; offered: number }[] }>(
        `/spaces/${space.id}/organiser/gaps`,
      ),
    [space.id],
  );
  return (
    <section>
      <h2>Skills wanted and offered</h2>
      <Show of={gaps}>
        {({ items }) => {
          if (!items.length) return <Empty title="Nobody has listed a skill yet." />;
          const most = Math.max(...items.map((item) => Math.max(item.wanted, item.offered)));
          const shown = everything ? items : items.slice(0, FEW);
          const bar = (number: number) => ({ width: `${(number / most) * 100}%` });
          return (
            <>
              <table className="balance">
                <thead>
                  <tr>
                    <th scope="col">Skill</th>
                    <th scope="col">Wanted by</th>
                    <th scope="col">Offered by</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={item.skill_id}>
                      <th scope="row">{item.name}</th>
                      <td>
                        <span className="bar-cell wanted">
                          <span>{item.wanted}</span>
                          <i style={bar(item.wanted)} />
                        </span>
                      </td>
                      <td>
                        <span className="bar-cell offered">
                          <i style={bar(item.offered)} />
                          <span>{item.offered || "nobody"}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {items.length > FEW && (
                <button
                  type="button"
                  className="btn quiet"
                  aria-expanded={everything}
                  onClick={() => setEverything(!everything)}
                >
                  {everything ? "Show fewer" : `Show all ${items.length} skills`}
                </button>
              )}
            </>
          );
        }}
      </Show>
    </section>
  );
}

function Unanswered({ space }: { space: Space }) {
  const load = useLoad(
    () =>
      get<{ items: { skill_id: string; name: string; waiting: number; expired: number }[] }>(
        `/spaces/${space.id}/organiser/unanswered`,
      ),
    [space.id],
  );
  return (
    <section>
      <h2>Requests without an answer</h2>
      <p className="soft">Counts only. Nobody can see who asked, or what was written.</p>
      <Show of={load}>
        {({ items }) =>
          items.length ? (
            <ul className="rows">
              {items.map((item) => (
                <li key={item.skill_id}>
                  <b>{item.name}</b>: {item.waiting} waiting, {item.expired} ended without an answer
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Every request has had an answer." />
          )
        }
      </Show>
    </section>
  );
}
