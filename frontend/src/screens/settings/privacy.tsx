// Two circles of people: members of my communities, and strangers in discovery. Discovery has its
// own copy of what is shown, so nothing is published that was not chosen here.
import { type FormEvent, useEffect, useState } from "react";
import { useLinks, useSpaces } from "../../app/space";
import type { Discovery, LearnerProfile, PublishedSkill } from "../../contracts";
import { useAction } from "../../lib/action";
import { asRefusal, get, put, type Refusal, remove } from "../../lib/api";
import { useData, useLists } from "../../lib/data";
import { countryName, DAYS, LEVELS, languageName, listOf, nameIn } from "../../lib/names";
import type { MySkill } from "../../types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FilterChip,
  LinkButton,
  Notice,
  Portrait,
  Refused,
  Show,
  SkillTag,
  Switch,
  say,
  TextField,
} from "../../ui";

type Shown = keyof Discovery["show"];
const FIELDS: { key: Shown; label: string; of: (me: LearnerProfile, dept: string) => string }[] = [
  {
    key: "languages",
    label: "Languages",
    of: (me) => listOf(me.languages.map((one) => languageName(one.code))),
  },
  {
    key: "country",
    label: "Country",
    of: (me) => (me.country_code ? countryName(me.country_code) : ""),
  },
  { key: "city", label: "City", of: (me) => me.city ?? "" },
  { key: "institution", label: "Institution", of: (me) => me.institution?.name ?? "" },
  { key: "department", label: "Department", of: (_, dept) => dept },
];
const DAYTIMES = ["morning", "afternoon", "evening", "night"];
const keyOf = (one: PublishedSkill) => `${one.skill.id} ${one.direction}`;
const levelsOf = (one: PublishedSkill) =>
  one.target_level === null
    ? LEVELS[one.level]
    : `${LEVELS[one.level]}, wants to reach ${LEVELS[one.target_level]}`;

/** What I hold in every community, once each. Skills of one community alone cannot be published. */
function useMySkills(): { items?: PublishedSkill[]; error?: Refusal } {
  const { spaces } = useSpaces();
  const ids = spaces.data?.items.map((one) => one.id).join(" ");
  const [found, setFound] = useState<{ items?: PublishedSkill[]; error?: Refusal }>({});
  useEffect(() => {
    if (ids === undefined) return;
    let gone = false;
    const reading = ids
      .split(" ")
      .filter(Boolean)
      .map((id) => get<{ items: MySkill[] }>(`/spaces/${id}/me/skills`));
    Promise.all(reading).then(
      (all) => {
        const items = new Map<string, PublishedSkill>();
        for (const one of all.flatMap((answer) => answer.items)) {
          const skill = one.skill as MySkill["skill"] & { shared?: boolean };
          const mine = {
            skill: { id: skill.id, name: skill.name },
            direction: one.direction,
            level: one.level,
            target_level: one.target_level,
            study_together: one.study_together ?? false,
          };
          const complete = one.direction === "teach" || one.target_level !== null;
          if (skill.shared && complete && !items.has(keyOf(mine))) items.set(keyOf(mine), mine);
        }
        if (!gone) setFound({ items: [...items.values()] });
      },
      (problem) => !gone && setFound({ error: asRefusal(problem) }),
    );
    return () => {
      gone = true;
    };
  }, [ids]);
  return found;
}

function InCommunities({ profile }: { profile: LearnerProfile }) {
  const { busy, error, run } = useAction();
  const links = useLinks();
  return (
    <section>
      <h2>In your communities</h2>
      <p>
        Members see your name, portrait and skills. They never see your goals, your email or your
        whole week.
      </p>
      <Switch
        label="Show my studies, place, languages and interests to members"
        hint={
          profile.show_in_communities
            ? "Members see what you entered in your profile."
            : "Only you see them. They still help to order your own suggestions."
        }
        checked={profile.show_in_communities}
        disabled={busy}
        onChange={(show_in_communities) =>
          void run(async () => {
            const { institution, ...rest } = profile;
            await put("/me/learner-profile", {
              ...rest,
              institution_id: institution?.id ?? null,
              show_in_communities,
            });
            say(show_in_communities ? "Members can see them." : "Members can no longer see them.");
          })
        }
      />
      <Refused error={error} />
      <p>
        <a href={links.profile}>Change what is in your profile</a>
      </p>
    </section>
  );
}

function Preview({ draft, profile }: { draft: Discovery; profile: LearnerProfile }) {
  const lists = useLists().data;
  const department = profile.department ? nameIn(lists?.departments, profile.department) : "";
  const facts = FIELDS.filter((one) => draft.show[one.key])
    .map((one) => ({ ...one, value: one.of(profile, department) }))
    .filter((one) => one.value);
  const name = draft.public_name.trim() || "No name yet";
  return (
    <section className="settings-preview" aria-labelledby="settings-preview">
      <h3 id="settings-preview">What a stranger sees</h3>
      <Portrait of={{ display_name: name }} size="xl" />
      <p className="settings-preview-name">{name}</p>
      {draft.skills.length ? (
        <ul>
          {draft.skills.map((one) => (
            <li key={keyOf(one)}>
              <SkillTag way={one.study_together ? "both" : one.direction}>{one.skill.name}</SkillTag>
              <small>{levelsOf(one)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p>No skill is chosen yet.</p>
      )}
      <dl>
        {facts.map((one) => (
          <div key={one.key}>
            <dt>{one.label}</dt>
            <dd>
              {one.value}
              {one.key === "institution" && <small> not checked</small>}
            </dd>
          </div>
        ))}
        {draft.usual_times.length > 0 && (
          <div>
            <dt>Usually free</dt>
            <dd>{listOf(draft.usual_times.map((code) => nameIn(lists?.usual_times, code)))}</dd>
          </div>
        )}
      </dl>
      <p className="settings-preview-not">
        Not your portrait, email, goals, exact times or communities.
      </p>
    </section>
  );
}

function Editor({ saved, profile }: { saved: Discovery; profile: LearnerProfile }) {
  const [draft, setDraft] = useState(saved);
  const lists = useLists().data;
  const links = useLinks();
  const mine = useMySkills();
  const { busy, error, run, clear } = useAction();
  const [missing, setMissing] = useState(false);
  const set = (values: Partial<Discovery>) => {
    clear();
    setMissing(false);
    setDraft({ ...draft, ...values });
  };
  const chosen = new Set(draft.skills.map(keyOf));
  // What was published stays in the list, also when it is not in a community any more.
  const now = mine.items ?? [];
  const choices = [
    ...now,
    ...saved.skills.filter((one) => !now.some((other) => keyOf(other) === keyOf(one))),
  ];
  const department = profile.department ? nameIn(lists?.departments, profile.department) : "";
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  function publish(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!draft.skills.length) {
      setMissing(true);
      return;
    }
    void run(async () => {
      const answer = await put<Discovery>("/me/discovery", {
        public_name: draft.public_name.trim(),
        show: draft.show,
        usual_times: draft.usual_times,
        skills: draft.skills.map((one) => {
          // With the level that it has in my profile today
          const { skill, ...rest } = now.find((other) => keyOf(other) === keyOf(one)) ?? one;
          return { ...rest, skill_id: skill.id };
        }),
      });
      setDraft(answer);
      say(saved.on ? "Your page in discovery is saved." : "People in discovery can find you now.");
    });
  }

  return (
    <div className="settings-discovery">
      <form onSubmit={publish}>
        <TextField
          label="Public name"
          hint="It can be another name than in your communities. Leave out links and phone numbers."
          required
          maxLength={80}
          value={draft.public_name}
          error={error?.fields.find((one) => one.field.includes("public_name"))?.message}
          onChange={(event) => set({ public_name: event.target.value })}
        />
        <fieldset>
          <legend>Skills to show</legend>
          <p>At least one. They are shown with the level in your profile.</p>
          {choices.length ? (
            <div className="settings-chips">
              {choices.map((one) => (
                <FilterChip
                  key={keyOf(one)}
                  on={chosen.has(keyOf(one))}
                  disabled={!chosen.has(keyOf(one)) && chosen.size >= 20}
                  onChange={(on) =>
                    set({
                      skills: on
                        ? [...draft.skills, one]
                        : draft.skills.filter((other) => keyOf(other) !== keyOf(one)),
                    })
                  }
                >
                  {one.direction === "teach" ? "Teach" : "Learn"} {one.skill.name}
                </FilterChip>
              ))}
            </div>
          ) : mine.error ? (
            <Refused error={mine.error} />
          ) : mine.items ? (
            <EmptyState
              small
              title="Your profile has no skill to show"
              action={
                <LinkButton look="soft" href={links.profile}>
                  Add a skill
                </LinkButton>
              }
            >
              Skills that only one community uses cannot be shown to strangers.
            </EmptyState>
          ) : (
            <p role="status">Loading your skills</p>
          )}
          {missing && (
            <Notice tone="danger" title="Choose at least one skill. Without one, nobody can find you." />
          )}
        </fieldset>
        <fieldset>
          <legend>About you</legend>
          <p>To search by one of these, you have to show yours too.</p>
          {FIELDS.map((one) => {
            const value = one.of(profile, department);
            return (
              <Switch
                key={one.key}
                label={one.label}
                hint={value || "Not in your profile, so nothing is shown"}
                checked={draft.show[one.key]}
                onChange={(on) => set({ show: { ...draft.show, [one.key]: on } })}
              />
            );
          })}
        </fieldset>
        <fieldset>
          <legend>Usually free</legend>
          <p>Only rough times. Your exact week is never shown.</p>
          <table className="settings-times">
            <thead>
              <tr>
                <td />
                {DAYTIMES.map((time) => (
                  <th key={time} scope="col">
                    {time[0]!.toUpperCase() + time.slice(1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day, i) => (
                <tr key={day}>
                  <th scope="row">{day}</th>
                  {DAYTIMES.map((time) => {
                    const code = `${i}_${time}`;
                    const on = draft.usual_times.includes(code);
                    return (
                      <td key={time}>
                        <input
                          type="checkbox"
                          aria-label={`${day} ${time}`}
                          checked={on}
                          onChange={() =>
                            set({
                              usual_times: on
                                ? draft.usual_times.filter((other) => other !== code)
                                : [...draft.usual_times, code].sort(
                                    (a, b) =>
                                      Number(a[0]) - Number(b[0]) ||
                                      DAYTIMES.indexOf(a.slice(2)) - DAYTIMES.indexOf(b.slice(2)),
                                  ),
                            })
                          }
                        />
                        {on && <span aria-hidden="true">Free</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </fieldset>
        <Refused error={error} />
        <div className={changed ? "settings-end is-open" : "settings-end"}>
          <Button type="submit" busy={busy} disabled={saved.on && !changed}>
            {saved.on ? "Save what strangers see" : "Switch on discovery"}
          </Button>
          {saved.on && !changed && <span>Everything is saved.</span>}
        </div>
      </form>
      <Preview draft={draft} profile={profile} />
    </div>
  );
}

function InDiscovery({ profile }: { profile: LearnerProfile }) {
  const discovery = useData<Discovery>("/me/discovery");
  return (
    <section>
      <Show of={discovery}>
        {(saved) => (
          <>
            <header>
              <h2>In discovery</h2>
              <Badge tone={saved.on ? "mint" : "plain"} icon={saved.on ? "eye" : "hidden"}>
                {saved.on ? "On" : "Off"}
              </Badge>
            </header>
            {saved.available ? (
              <>
                <p>
                  {saved.on
                    ? "People outside your communities who also switched this on can find you."
                    : "Switch it on to find people outside your communities, and to be found by them. Only people who switched it on are there."}{" "}
                  You decide about every part.
                </p>
                {saved.on && (
                  <ConfirmDialog
                    open={(start, busy) => (
                      <Button look="soft" icon="hidden" busy={busy} onClick={start}>
                        Switch off discovery
                      </Button>
                    )}
                    title="Switch off discovery?"
                    body={() => (
                      <ul>
                        <li>Nobody new can find you, and you cannot search there.</li>
                        <li>What you published is deleted.</li>
                        <li>Contacts that wait for an answer are closed.</li>
                        <li>Your private pairs stay, and keep your public name.</li>
                      </ul>
                    )}
                    confirm="Switch off discovery"
                    keep="Keep it on"
                    act={async () => {
                      await remove("/me/discovery");
                      say("Discovery is off. Nobody there can find you.");
                    }}
                  />
                )}
                {/* Begins again when it was switched on or off, but not after a save. */}
                <Editor key={String(saved.on)} saved={saved} profile={profile} />
              </>
            ) : (
              <p>This server does not offer discovery, so nobody outside your communities sees you.</p>
            )}
          </>
        )}
      </Show>
    </section>
  );
}

export function Privacy() {
  const profile = useData<LearnerProfile>("/me/learner-profile");
  return (
    <Show of={profile}>
      {(mine) => (
        <>
          <InDiscovery profile={mine} />
          <InCommunities profile={mine} />
          <section>
            <h2>In a private pair</h2>
            <p>
              Your partner sees your public name, your portrait and your time zone. Of the rest they
              see only what you show in discovery. They never see the name of your account.
            </p>
          </section>
        </>
      )}
    </Show>
  );
}
