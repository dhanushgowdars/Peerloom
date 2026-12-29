// For organisers: what is wanted and missing, invites, and the settings of the community.
// Everything about skills and requests is a count. Nobody is named.
import { useState } from "react";
import { useLinks, useSpace } from "../../app/space";
import { useAction } from "../../lib/action";
import { patch, post, Refusal, remove } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { count } from "../../lib/names";
import { HERE, zoneName } from "../../lib/time";
import type { Invite } from "../../types";
import {
  Button,
  Combobox,
  ConfirmDialog,
  EmptyState,
  Form,
  Icon,
  LinkButton,
  Refused,
  say,
  Select,
  Show,
  SubmitButton,
  TextField,
  When,
} from "../../ui";

type Count = {
  skill_id: string;
  name: string;
  wanted: number;
  offered: number;
  without_match: number;
};
type Unanswered = { skill_id: string; name: string; waiting: number; expired: number };

const MOST_DOTS = 14;
/** One dot is one person. More than fit are written as a number. */
const Dots = ({ number, kind }: { number: number; kind: string }) => (
  <span className={`community-dots is-${kind}`} aria-hidden="true">
    {Array.from({ length: Math.min(number, MOST_DOTS) }, (_, i) => (
      <i key={i} />
    ))}
  </span>
);

const FEW = 8;

export function Skills() {
  const space = useSpace();
  const links = useLinks();
  const counts = useData<{ items: Count[] }>(`${space.api}/organiser/gaps`);
  const [everything, setEverything] = useState(false);
  return (
    <>
      <Show of={counts}>
        {({ items }) => {
          if (!items.length)
            return (
              <EmptyState
                title="Nobody has listed a skill yet"
                action={<LinkButton href={links.profile}>Add your own skills</LinkButton>}
              >
                Once people say what they want to learn and can teach, you see here what is missing.
              </EmptyState>
            );
          const [worst] = items;
          const missing = worst && worst.without_match > 0 ? worst : undefined;
          const shown = everything ? items : items.slice(0, FEW);
          return (
            <>
              <section
                className={missing ? "community-gap" : "community-gap is-fine"}
                aria-label="What is missing most"
              >
                <div>
                  <h2>
                    {missing
                      ? missing.offered
                        ? `${missing.name} needs someone who knows more`
                        : `Nobody can be asked to teach ${missing.name}`
                      : "Everyone can find someone"}
                  </h2>
                  <p>
                    {missing
                      ? `${count(missing.without_match, "person wants", "people want")} to learn it, and nobody here who is open to requests is at a higher level.`
                      : "For each skill that someone wants, there is a person at a higher level who is open to requests."}
                  </p>
                </div>
                {missing && (
                  <LinkButton look="ink" href={links.community("invites")}>
                    Invite someone who knows it
                  </LinkButton>
                )}
              </section>
              <table className="community-table">
                <caption>
                  Wanted and offered. One dot is one person, and nobody is named.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Skill</th>
                    <th scope="col">Want to learn it</th>
                    <th scope="col">Can be asked to teach it</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((one) => (
                    <tr key={one.skill_id}>
                      <th scope="row">{one.name}</th>
                      <td>
                        <b>{one.wanted}</b> <Dots number={one.wanted} kind="learn" />
                      </td>
                      <td>
                        <b>{one.offered || "Nobody"}</b> <Dots number={one.offered} kind="teach" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {items.length > FEW && (
                <Button
                  look="soft"
                  aria-expanded={everything}
                  onClick={() => setEverything(!everything)}
                >
                  {everything ? "Show fewer" : `Show all ${items.length} skills`}
                </Button>
              )}
            </>
          );
        }}
      </Show>
      <Waiting />
    </>
  );
}

function Waiting() {
  const space = useSpace();
  const found = useData<{ items: Unanswered[] }>(`${space.api}/organiser/unanswered`);
  return (
    <section className="community-part">
      <h2>Requests without an answer</h2>
      <p className="soft">Only counts. Nobody can see who asked, or what was written.</p>
      <Show of={found} small>
        {({ items }) =>
          items.length ? (
            <ul className="community-lines">
              {items.map((one) => (
                <li key={one.skill_id}>
                  <b>{one.name}</b>
                  <span>
                    {[
                      one.waiting && `${one.waiting} waiting`,
                      one.expired && `${one.expired} ended without an answer in the last 30 days`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="community-good">
              <Icon name="check" /> No request is waiting, and none ended without an answer.
            </p>
          )
        }
      </Show>
    </section>
  );
}

// --- Invites -----------------------------------------------------------------------------

export function Invites() {
  const space = useSpace();
  const path = `${space.api}/invites`;
  const invites = useData<{ items: Invite[] }>(path);
  const [made, setMade] = useState<Invite & { code: string }>();
  const { error, run } = useAction();
  const copy = (text: string, what: string) =>
    void run(async () => {
      await navigator.clipboard.writeText(text).catch(() => {
        throw new Refusal(0, "copy", "This browser did not allow it. Select the code instead.");
      });
      say(`${what} copied.`);
    });
  return (
    <>
      <section className="community-invite" aria-label="New invite">
        {made ? (
          <div role="status">
            <h2>Send this code</h2>
            <code>{made.code}</code>
            <p>
              It is shown only now. It works for {count(made.max_uses, "person", "people")}, until{" "}
              <When from={made.expires_at} zone={HERE} />.
            </p>
            <div className="community-acts">
              {/* Browsers allow copying only on a secure address. */}
              {window.isSecureContext && (
                <>
                  <Button
                    look="butter"
                    icon="link"
                    onClick={() =>
                      copy(`${location.origin}${location.pathname}#/join/${made.code}`, "Link")
                    }
                  >
                    Copy a link
                  </Button>
                  <Button look="clear" icon="copy" onClick={() => copy(made.code, "Code")}>
                    Copy the code
                  </Button>
                </>
              )}
              <button type="button" onClick={() => setMade(undefined)}>
                Create another
              </button>
            </div>
            <Refused error={error} />
          </div>
        ) : (
          <>
            <h2>Bring someone in</h2>
            <p>Whoever has the code can join and see everyone here. Send it only to people you know.</p>
            <Form
              label="New invite"
              className="community-new"
              action={async (data) =>
                setMade(
                  await post(path, {
                    max_uses: Number(data.get("max_uses")),
                    valid_days: Number(data.get("valid_days")),
                  }),
                )
              }
            >
              <Select
                name="max_uses"
                label="For how many people"
                defaultValue={30}
                options={[1, 5, 10, 30, 60, 100, 200, 500].map((value) => ({
                  value,
                  label: count(value, "person", "people"),
                }))}
              />
              <Select
                name="valid_days"
                label="Works for"
                defaultValue={14}
                options={[1, 7, 14, 30, 90].map((value) => ({
                  value,
                  label: count(value, "day"),
                }))}
              />
              <SubmitButton look="butter">Create an invite</SubmitButton>
            </Form>
          </>
        )}
      </section>
      <section className="community-part">
        <h2>Open invites</h2>
        <Show of={invites} small>
          {({ items }) =>
            items.length ? (
              <ul className="community-lines">
                {items.map((one) => (
                  <li key={one.id}>
                    <b>
                      Used by {one.use_count} of {one.max_uses}
                    </b>
                    <span>
                      Works until <When from={one.expires_at} zone={HERE} />
                    </span>
                    <ConfirmDialog
                      open={(start) => (
                        <Button look="soft" size="s" onClick={start}>
                          Cancel invite
                        </Button>
                      )}
                      title="Cancel this invite?"
                      body={() => <p>Its code stops working for everyone who has it.</p>}
                      confirm="Cancel this invite"
                      keep="Keep it"
                      act={async () => {
                        await remove(`${path}/${one.id}`);
                        if (made?.id === one.id) setMade(undefined);
                        say("Invite cancelled.");
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft">None. Codes that were used up or have ended are not shown.</p>
            )
          }
        </Show>
      </section>
    </>
  );
}

// --- Settings ----------------------------------------------------------------------------

const zones = () => {
  const all = Intl.supportedValuesOf("timeZone");
  return all.map((value) => ({ value, label: zoneName(value) }));
};

export function Settings() {
  const space = useSpace();
  const [zone, setZone] = useState({ value: space.time_zone, label: zoneName(space.time_zone) });
  const list = useAll<{ area: string }>(`${space.api}/skills`);
  const areas = [...new Set(list.data?.map((one) => one.area))].sort();
  const [area, setArea] = useState("");
  return (
    <div className="community-settings">
      <section>
        <h2>Name and time zone</h2>
        <Form
          label="Name and time zone"
          keep
          done="Community saved."
          action={(data) =>
            patch(space.api, { name: data.get("name"), time_zone: zone.value })
          }
        >
          <TextField name="name" label="Name" required maxLength={80} defaultValue={space.name} />
          <Combobox
            label="Time zone"
            hint="Everyone still sees times in their own."
            options={zones()}
            value={zone}
            onChange={(next) => next && setZone(next)}
          />
          <SubmitButton>Save</SubmitButton>
        </Form>
      </section>
      <section>
        <h2>A skill that is missing</h2>
        <Form
          label="Add to the skill list"
          done="Skill added to the list."
          action={(data) =>
            post(`${space.api}/skills`, { name: data.get("name"), area: data.get("area") }).then(
              () => setArea(""),
            )
          }
        >
          <TextField
            name="name"
            label="New skill"
            hint="Everyone in this community can then choose it."
            required
            maxLength={80}
          />
          <Combobox
            label="Area"
            name="area"
            placeholder="Choose or write one"
            options={areas.map((one) => ({ value: one, label: one }))}
            value={area ? { value: area, label: area } : null}
            onChange={(next) => setArea(next?.value ?? "")}
            create={{ label: (words) => `New area “${words}”`, act: setArea }}
          />
          {area ? (
            <SubmitButton look="soft">Add to the list</SubmitButton>
          ) : (
            <Button look="soft" disabled>
              Choose an area first
            </Button>
          )}
        </Form>
      </section>
      <section className="community-closing">
        <h2>Closing this community</h2>
        <p>
          It cannot be deleted from here yet. To go, make someone else an organiser and leave. When
          the last person deletes their account, its name is erased and its invites stop working.
        </p>
      </section>
    </div>
  );
}
