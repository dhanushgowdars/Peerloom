import { go, linksFor, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useSpaces } from "../../app/space";
import { post } from "../../lib/api";
import { HERE, zoneName } from "../../lib/time";
import type { Space } from "../../types";
import {
  Badge,
  ErrorState,
  Form,
  Icon,
  LinkButton,
  Panel,
  PersonChip,
  Portrait,
  Show,
  Skeleton,
  SubmitButton,
  TextField,
} from "../../ui";
import "./switcher.css";

/** What the name of the community in the bar opens. The shell draws the panel around it. */
export function SwitcherPanel({ close }: { close: () => void }) {
  const { space, spaces, pairs } = useSpaces();
  const open = pairs.data?.items.filter((pair) => !pair.ended) ?? [];
  return (
    <div className="switcher">
      <Show of={spaces} small waiting={<Skeleton shape="row" times={2} />}>
        {({ items }) => (
          <ul>
            {items.map((one) => (
              <li key={one.id}>
                <a
                  href={linksFor(one.id).home}
                  aria-current={one.id === space?.id ? "true" : undefined}
                  onClick={close}
                >
                  <span>
                    <b>{one.name}</b>
                    {one.my_role === "organiser" && <small>You are an organiser</small>}
                  </span>
                  {one.id === space?.id && <Icon name="check" />}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Show>
      {open.length > 0 && (
        <>
          <h3>Just the two of you</h3>
          <ul>
            {open.map((pair) => (
              <li key={pair.space_id}>
                <a
                  href={linksFor(pair.space_id).home}
                  aria-current={pair.space_id === space?.id ? "true" : undefined}
                  onClick={close}
                >
                  <PersonChip of={pair.partner} size="s" />
                  {pair.space_id === space?.id && <Icon name="check" />}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <a className="switcher-more" href={linksFor(null).communities} onClick={close}>
        <Icon name="plus" /> Join or start a community
      </a>
    </div>
  );
}

const open = (space: Space) => go(linksFor(space.id).home);

/** The whole page, at #/communities, and at #/join/<code> with a code filled in. */
export default function Communities() {
  const { key, arg } = useRoute();
  const { user, guest } = useMe();
  const { space, spaces, pairs } = useSpaces();
  // With a code, or with nothing to list, the ways in get the whole page.
  const code = key.startsWith("join/") ? (arg ?? undefined) : undefined;
  const all = pairs.data?.items ?? [];
  const mine = spaces.data?.items;
  const none = mine?.length === 0 && all.length === 0;
  // The accounts of the sample may only use the sample, so they get no forms that would be refused.
  const own = !guest && !user.is_sample;
  return (
    <div className={code ? "communities is-new is-joining" : none ? "communities is-new" : "communities"}>
      <header>
        <h1>
          {code ? "Join a community" : none ? "Find your first community" : "Your communities"}
        </h1>
        <p>
          A community is one class, club or team. Only its members can see what is in it.
        </p>
      </header>
      <div className="communities-parts">
        <div className="communities-lists">
          <Show of={spaces} waiting={<Skeleton shape="row" times={2} />}>
            {({ items }) =>
              items.length ? (
                <ul className="communities-list">
                  {items.map((one) => (
                    <li key={one.id}>
                      <a href={linksFor(one.id).home}>
                        <span>
                          <b>{one.name}</b>
                          <small>
                            {one.my_role === "organiser" ? "You are an organiser" : "You are a member"}
                            {one.is_sample && ". Everyone in it is invented"}
                          </small>
                        </span>
                        {one.id === space?.id && <Badge tone="ink">Open now</Badge>}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="communities-none">
                  You are not in a community yet. Ask the person who runs your class or club for an
                  invite code, or start one yourself.
                </p>
              )
            }
          </Show>
          {pairs.error && !pairs.data && <ErrorState error={pairs.error} retry={pairs.reload} small />}
          {all.length > 0 && (
            <section>
              <h2>Just the two of you</h2>
              <ul className="communities-pairs">
                {all.map((pair) => (
                  <li key={pair.space_id}>
                    <a href={linksFor(pair.space_id).home} className={pair.ended ? "is-ended" : ""}>
                      <Portrait of={pair.partner} size="l" />
                      <span>
                        <b>{pair.partner.display_name}</b>
                        <small>{pair.ended ? "Ended. You can still read it" : "Private pair"}</small>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {own ? (
          <div className="communities-ways">
            <Panel tone="cobalt" label="Join with an invite">
              <h2>Join with an invite</h2>
              <Form
                key={code}
                keep
                action={async (data) =>
                  open(
                    await post<Space>("/invites/accept", { code: String(data.get("code")).trim() }),
                  )
                }
              >
                <TextField
                  name="code"
                  label="Invite code"
                  hint={
                    code
                      ? "It is from the link that you opened."
                      : "From an organiser. If you have a link, open it instead."
                  }
                  required
                  autoComplete="off"
                  spellCheck={false}
                  defaultValue={code}
                />
                <SubmitButton look="butter">Join</SubmitButton>
              </Form>
            </Panel>
            <Panel tone="line" label="Start a community">
              <h2>Start a community</h2>
              <Form
                keep
                action={async (data) =>
                  open(
                    await post<Space>("/spaces", {
                      name: String(data.get("name")).trim(),
                      time_zone: HERE,
                    }),
                  )
                }
              >
                <TextField
                  name="name"
                  label="Name of the community"
                  hint={`You become its organiser and can invite people. Its time zone is ${zoneName(HERE)}.`}
                  required
                  maxLength={80}
                />
                <SubmitButton look="soft">Create</SubmitButton>
              </Form>
            </Panel>
          </div>
        ) : (
          <Panel tone="butter" className="communities-sample">
            <h2>Joining needs an account of your own</h2>
            <p>
              {code
                ? "An invite code cannot be used from the sample. Sign out, create an account, and open the link again."
                : "In the sample you cannot join or start a real community."}
            </p>
            <LinkButton look="ink" href={linksFor(null).settings()}>
              See what you can do
            </LinkButton>
          </Panel>
        )}
      </div>
    </div>
  );
}
