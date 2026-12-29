// #/demo: six situations, each with an invented person who is filled in already. One press on
// "Enter" is enough. Everything else on this page is optional.
import { useState } from "react";
import { linksFor, setQuery, useRoute } from "../../app/routes";
import { useSession } from "../../app/session";
import type { GuestEntered, GuestProfile, Scenario, ScenarioCode } from "../../contracts";
import { useAction } from "../../lib/action";
import { get, post, withQuery } from "../../lib/api";
import { useData } from "../../lib/data";
import { listOf } from "../../lib/names";
import { HERE } from "../../lib/time";
import type { SignedIn } from "../../types";
import { Button, ErrorState, Icon, LinkButton, Notice, Portrait } from "../../ui";
import { PublicBar, PublicFoot } from "../landing/public";
import { EditProfile } from "./edit";
import { freeTime, learned, levelWords, says, taught } from "./profile";
import { SharedSample } from "./sample";
import "./guest.css";

const links = linksFor(null);
const LAST_VARIANT = 9999;
const pathOf = (scenario: ScenarioCode, variant: number) =>
  withQuery("/demo/profile", { scenario, variant: String(variant), time_zone: HERE });

function Facts({ profile }: { profile: GuestProfile }) {
  return (
    <ul className="guest-facts">
      {learned(profile).map((one) => (
        <li key={one.skill.id}>
          <Icon name="learn" />
          <span>
            Learn <b>{one.skill.name}</b> <small>{levelWords(one)}</small>
          </span>
        </li>
      ))}
      {taught(profile).map((one) => (
        <li key={one.skill.id}>
          <Icon name="teach" />
          <span>
            Teach <b>{one.skill.name}</b> <small>{levelWords(one)}</small>
          </span>
        </li>
      ))}
      {profile.goals.slice(0, 1).map((goal) => (
        <li key={goal.text}>
          <Icon name="goal" />
          <span>{goal.text}</span>
        </li>
      ))}
      <li>
        <Icon name="clock" />
        <span>{freeTime(profile)}</span>
      </li>
    </ul>
  );
}

/** One of six people who stand at the edge of the page. The one who is chosen stands up. */
function Figure(props: {
  scenario: Scenario;
  variant: number;
  edited?: GuestProfile;
  chosen: boolean;
  onChoose: () => void;
}) {
  const { scenario, chosen } = props;
  const read = useData<GuestProfile>(pathOf(scenario.code, props.variant));
  const profile = props.edited ?? read.data;
  return (
    <label className="guest-figure">
      <input
        type="radio"
        name="scenario"
        value={scenario.code}
        checked={chosen}
        onChange={props.onChoose}
      />
      {chosen && profile && (
        <span className="guest-says" aria-hidden="true">
          {says(profile)}
        </span>
      )}
      <span className="guest-stand">
        {profile && (
          <Portrait
            of={{ display_name: profile.name, portrait: profile.portrait }}
            size="fill"
            shape="bare"
          />
        )}
      </span>
      <span className="guest-title">{scenario.title}</span>
    </label>
  );
}

function Chooser({ items }: { items: Scenario[] }) {
  const { me, enter, forget } = useSession();
  const { query } = useRoute();
  const { busy, error, run, clear } = useAction();
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<string, GuestProfile>>({});
  // Each situation begins with another person, so that six different people stand here.
  const [turns, setTurns] = useState<Partial<Record<ScenarioCode, number>>>({});

  const asked = query.get("as");
  const scenario = items.find((one) => one.code === asked) ?? items[0]!;
  const variantOf = (code: ScenarioCode) => {
    const own = query.get("who");
    if (code === scenario.code && own && /^\d{1,4}$/.test(own)) return Number(own);
    return turns[code] ?? 2 * items.findIndex((one) => one.code === code);
  };
  const variant = variantOf(scenario.code);
  const key = `${scenario.code} ${variant}`;
  const read = useData<GuestProfile>(pathOf(scenario.code, variant));
  const edited = edits[key];
  const profile = edited ?? read.data;
  const name = profile?.name.trim();
  const real = me && !me.guest && !me.user.is_sample;

  const choose = (code: ScenarioCode, who: number) => {
    clear();
    setTurns({ ...turns, [scenario.code]: variant, [code]: who });
    setQuery({ as: code, who: String(who) });
  };
  const go = () =>
    run(async () => {
      if (!profile) return;
      if (real) await post("/auth/sign-out");
      try {
        const { space_id } = await post<GuestEntered>("/auth/guest", profile);
        // Read again, because only this answer says until when the copy is kept.
        enter(await get<SignedIn>("/me"), linksFor(space_id).home);
      } catch (problem) {
        if (real) forget();
        throw problem;
      }
    });

  return (
    <>
      <div className="guest-field">
        <PublicBar dark />
        <main tabIndex={-1} className="guest-first">
          <div className="guest-top">
            <div className="guest-words">
              <h1 className={(name?.length ?? 0) > 14 ? "is-long" : undefined}>
                Try Peerloom as{" "}
                <span className="guest-name" key={key}>
                  {name || "…"}
                </span>
              </h1>
              <p className="guest-summary">{scenario.summary}</p>
              <div className="guest-actions">
                <Button look="butter" busy={busy || !profile} onClick={() => void go()}>
                  {real ? `Sign out and enter as ${name ?? "a guest"}` : `Enter as ${name ?? "a guest"}`}
                </Button>
                <Button
                  look="clear"
                  icon="reload"
                  disabled={busy}
                  onClick={() => choose(scenario.code, variant >= LAST_VARIANT ? 0 : variant + 1)}
                >
                  Someone else
                </Button>
                <Button look="text" disabled={busy || !profile} onClick={() => setEditing(true)}>
                  Change the profile
                </Button>
              </div>
              {error && (
                <Notice
                  tone="danger"
                  title={error.message}
                  action={
                    error.code === "signed_in" ? (
                      <Button look="soft" size="s" onClick={() => location.reload()}>
                        Load this page again
                      </Button>
                    ) : error.status === 422 ? (
                      <Button look="soft" size="s" onClick={() => setEditing(true)}>
                        Change the profile
                      </Button>
                    ) : undefined
                  }
                >
                  {error.fields.map((one) => one.message).join(". ")}
                  {(error.code === "demo_full" || error.code === "too_many_attempts") && (
                    <>
                      Until then, you can <a href={links.how}>read how it works</a> or{" "}
                      <a href={links.register}>create an account</a>.
                    </>
                  )}
                </Notice>
              )}
              {!error && real && (
                <p className="guest-small">
                  You are signed in as {me.user.display_name}. Guests enter without an account, so
                  you are signed out first. <a href={links.landing}>Go to Home instead</a>
                </p>
              )}
              {!error && me?.guest && (
                <p className="guest-small">
                  You are inside already as {me.user.display_name}. Entering again deletes that copy.{" "}
                  <a href={linksFor(me.guest.space_id).home}>
                    Go back in as {me.user.display_name}
                  </a>
                </p>
              )}
              {!error && !real && !me?.guest && (
                <p className="guest-small">
                  No email needed. Everyone inside is invented, and the club is a private copy that
                  only you can see. It is deleted afterwards.
                </p>
              )}
            </div>
            {profile ? (
              <Facts profile={profile} />
            ) : (
              read.error && (
                <Notice
                  tone="danger"
                  title={read.error.message}
                  action={
                    <Button look="soft" size="s" onClick={() => void read.reload()}>
                      Try again
                    </Button>
                  }
                />
              )
            )}
          </div>
          <fieldset className="guest-crowd">
            <legend>Or choose another situation</legend>
            {items.map((one) => {
              const who = variantOf(one.code);
              return (
                <Figure
                  key={one.code}
                  scenario={one}
                  variant={who}
                  edited={edits[`${one.code} ${who}`]}
                  chosen={one === scenario}
                  onChoose={() => choose(one.code, who)}
                />
              );
            })}
          </fieldset>
        </main>
      </div>
      {profile && (
        <EditProfile
          open={editing}
          onClose={() => setEditing(false)}
          profile={profile}
          changed={Boolean(edited)}
          onChange={(next) => setEdits({ ...edits, [key]: next })}
          onRestore={() => {
            const { [key]: _, ...rest } = edits;
            setEdits(rest);
          }}
        />
      )}
    </>
  );
}

function Closed() {
  return (
    <div className="guest-field">
      <PublicBar dark />
      <main tabIndex={-1} className="guest-closed">
        <h1>Guests cannot enter here</h1>
        <p className="guest-summary">
          This copy of Peerloom takes only people with an account. You can still read how it works.
        </p>
        <div className="guest-actions">
          <LinkButton look="butter" href={links.register}>
            Create an account
          </LinkButton>
          <LinkButton look="clear" href={links.how}>
            Read how it works
          </LinkButton>
        </div>
      </main>
    </div>
  );
}

export default function GuestEntry() {
  const scenarios = useData<{ available: boolean; items: Scenario[] }>("/demo/scenarios");
  const { data } = scenarios;
  const open = data?.available && data.items.length > 0;
  return (
    <div className="guest">
      {!data ? (
        <div className={scenarios.error ? undefined : "guest-field"}>
          <PublicBar dark={!scenarios.error} />
          <main tabIndex={-1} className="guest-closed">
            <h1>Try Peerloom as a guest</h1>
            {scenarios.error ? (
              <ErrorState error={scenarios.error} retry={scenarios.reload} />
            ) : (
              <p className="guest-summary" role="status">
                Finding someone for you
              </p>
            )}
          </main>
        </div>
      ) : open ? (
        <Chooser items={data.items} />
      ) : (
        <Closed />
      )}
      {open && (
        <section className="guest-more">
          <h2>What you find inside</h2>
          <div>
            <p>
              <b>A club of invented people.</b> {listOf(["Skills", "free time", "sessions"])} are
              made up. The rules that decide who fits you are the real ones.
            </p>
            <p>
              <b>Nobody is really there.</b> You press a button, marked as a demo, to let someone
              answer you.
            </p>
            <p>
              <b>Your own copy.</b> No other visitor can see what you do. It closes after two hours
              without use, and after eight hours at the latest.
            </p>
          </div>
        </section>
      )}
      {data && <SharedSample />}
      <PublicFoot />
    </div>
  );
}
