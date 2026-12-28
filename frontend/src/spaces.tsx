import { useEffect } from "react";
import { get, post } from "./api";
import type { Space } from "./types";
import { Form, HERE, PageHead, Show, useLoad, zoneName } from "./ui";
import { Swatch } from "./weave";

const open = (space: Space) => {
  location.hash = `#/space/${space.id}`;
};

export function SpacesPage({ code, fresh }: { code?: string; fresh: boolean }) {
  const spaces = useLoad(() => get<{ items: Space[] }>("/spaces"), []);
  const only = fresh && spaces.data?.items.length === 1 ? spaces.data.items[0] : undefined;
  useEffect(() => {
    if (only) location.replace(`#/space/${only.id}`);
  }, [only]);
  return (
    <>
      <PageHead title="Your spaces">
        <p className="soft">
          A space is one class, club or cohort. Only its members can see what is in it.
        </p>
      </PageHead>
      <Show of={spaces}>
        {({ items }) =>
          items.length ? (
            <ul className="space-list">
              {items.map((space) => (
                <li key={space.id}>
                  <a href={`#/space/${space.id}`}>
                    <Swatch id={space.id} size={64} />
                    <span>
                      <b>{space.name}</b>
                      <span className="soft">
                        {space.my_role === "organiser"
                          ? "You are an organiser"
                          : "You are a member"}
                        {space.is_sample && ". Sample data"}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="lead">
              You are not in a space yet. Join one with an invite code, or create one.
            </p>
          )
        }
      </Show>
      <div className="two-ways">
        <section>
          <h2>Join with an invite</h2>
          <p className="soft">An organiser of the space can give you a code.</p>
          <Form
            label="Join"
            submit={async (v) =>
              open(await post<Space>("/invites/accept", { code: v.text("code") }))
            }
          >
            <label>
              Invite code
              <input name="code" required defaultValue={code} autoComplete="off" />
            </label>
          </Form>
        </section>
        <section>
          <h2>Create a space</h2>
          <p className="soft">You become its organiser, and can invite others.</p>
          <Form
            label="Create"
            kind="quiet"
            submit={async (v) =>
              open(await post<Space>("/spaces", { name: v.text("name"), time_zone: HERE }))
            }
          >
            <label>
              Name
              <small>Its time zone will be {zoneName(HERE)}.</small>
              <input name="name" required maxLength={80} />
            </label>
          </Form>
        </section>
      </div>
    </>
  );
}
