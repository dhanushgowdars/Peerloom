// Everything in a guest's profile can be changed before entering. The server checks it on entry.
import { useId } from "react";
import type { Comfort, GuestProfile, ScenarioCode } from "../../contracts";
import { useData, useLists } from "../../lib/data";
import { DAYS, LEVELS } from "../../lib/names";
import { clock, zoneName } from "../../lib/time";
import type { SkillRef } from "../../types";
import {
  Button,
  Checkbox,
  Combobox,
  IconButton,
  MultiCombobox,
  Portrait,
  Select,
  Sheet,
  Switch,
  TextArea,
  TextField,
} from "../../ui";

const CODES: ScenarioCode[] = [
  "beginner",
  "mentor",
  "exchange",
  "two_beginners",
  "international",
  "helper",
];
/**
 * The names and ids of skills. No public address lists them all, so these are the ones that the
 * twelve situations use.
 */
function useSkills(own: SkillRef[]): SkillRef[] {
  const all = new Map(own.map((skill) => [skill.id, skill]));
  // The number of hooks is always the same.
  for (const code of CODES)
    for (const variant of [0, 1]) {
      const read = useData<GuestProfile>(`/demo/profile?scenario=${code}&variant=${variant}`);
      for (const { skill } of read.data?.skills ?? []) all.set(skill.id, skill);
    }
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const COMFORT: { value: Comfort; label: string }[] = [
  { value: "conversational", label: "Conversational" },
  { value: "comfortable", label: "Comfortable" },
  { value: "fluent", label: "Fluent" },
];
const levels = (from: number, to = 3) =>
  LEVELS.map((label, value) => ({ value, label })).slice(from, to + 1);
const HALVES = Array.from({ length: 49 }, (_, i) => clock(i * 30));
const times = (own: string, keep: (time: string) => boolean) =>
  [...new Set([...HALVES, own])]
    .filter(keep)
    .sort()
    .map((time) => ({ value: time, label: time }));
const ZONES = Intl.supportedValuesOf("timeZone");
const without = <T,>(list: T[], at: number) => list.filter((_, i) => i !== at);
const changed = <T,>(list: T[], at: number, values: Partial<T>) =>
  list.map((one, i) => (i === at ? { ...one, ...values } : one));

type Props = {
  open: boolean;
  onClose: () => void;
  profile: GuestProfile;
  changed: boolean;
  onChange: (profile: GuestProfile) => void;
  onRestore: () => void;
};

export function EditProfile(props: Props) {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      size="l"
      title={`${props.profile.name.trim() || "This person"}’s profile`}
      footer={
        <>
          <Button look="soft" icon="reset" disabled={!props.changed} onClick={props.onRestore}>
            Auto-fill again
          </Button>
          <Button onClick={props.onClose}>Use this profile</Button>
        </>
      }
    >
      <Fields {...props} />
    </Sheet>
  );
}

function Fields({ profile, onChange }: Props) {
  const id = useId();
  const lists = useLists().data;
  const { about, skills, goals, week } = profile;
  const set = (values: Partial<GuestProfile>) => onChange({ ...profile, ...values });
  const setAbout = (values: Partial<GuestProfile["about"]>) =>
    set({ about: { ...about, ...values } });
  const known = useSkills(skills.map((one) => one.skill));
  const options = (all?: { code: string; name: string }[]) =>
    all?.map((one) => ({ value: one.code, label: one.name }));
  const named = (all: { code: string; name: string }[] | undefined, code: string) => ({
    value: code,
    label: all?.find((one) => one.code === code)?.name ?? code,
  });
  const country = about.country_code;
  return (
    <div className="guest-edit">
      <p className="soft">Change anything, or nothing. It is used only in your own copy.</p>

      <section aria-labelledby={`${id}-who`}>
        <h3 id={`${id}-who`}>Person</h3>
        <TextField
          label="Name"
          value={profile.name}
          required
          maxLength={80}
          error={profile.name.trim() ? undefined : "Write a name"}
          onChange={(event) => set({ name: event.target.value })}
        />
        <fieldset>
          <legend className="ui-label">Drawing</legend>
          <div className="guest-drawings">
            {[null, ...(lists?.portraits ?? [])].map((portrait, i) => (
              <label key={portrait ?? "none"}>
                <input
                  type="radio"
                  name="drawing"
                  checked={profile.portrait === portrait}
                  onChange={() => set({ portrait })}
                />
                <Portrait of={{ display_name: profile.name || "?", portrait }} />
                <span className="unseen">{portrait ? `Drawing ${i}` : "Initials"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby={`${id}-skills`}>
        <h3 id={`${id}-skills`}>Skills</h3>
        <ul className="guest-items">
          {skills.map((one, i) => {
            const { name } = one.skill;
            const teach = one.direction === "teach";
            const change = (values: Partial<typeof one>) =>
              set({ skills: changed(skills, i, values) });
            return (
              <li key={`${one.skill.id} ${one.direction}`}>
                <header>
                  <b>{name}</b>
                  <IconButton
                    icon="trash"
                    label={`Remove ${name}`}
                    onClick={() => set({ skills: without(skills, i) })}
                  />
                </header>
                <div className="guest-fields">
                  <Select
                    label="I want to"
                    aria-label={`${name}: I want to`}
                    value={one.direction}
                    options={[
                      { value: "learn", label: "Learn it" },
                      { value: "teach", label: "Teach it" },
                    ]}
                    onChange={(event) =>
                      change(
                        event.target.value === "teach"
                          ? {
                              direction: "teach",
                              level: Math.max(1, one.level),
                              target_level: null,
                              study_together: false,
                            }
                          : {
                              direction: "learn",
                              level: Math.min(2, one.level),
                              target_level: 3,
                            },
                      )
                    }
                  />
                  <Select
                    label="Level now"
                    aria-label={`${name}: level now`}
                    value={one.level}
                    options={teach ? levels(1) : levels(0, 2)}
                    onChange={(event) => {
                      const level = Number(event.target.value);
                      change({
                        level,
                        target_level: teach ? null : Math.max(level + 1, one.target_level ?? 0),
                      });
                    }}
                  />
                  {!teach && (
                    <Select
                      label="Aim"
                      aria-label={`${name}: aim`}
                      value={one.target_level ?? 3}
                      options={levels(one.level + 1)}
                      onChange={(event) => change({ target_level: Number(event.target.value) })}
                    />
                  )}
                </div>
                {!teach && (
                  <Checkbox
                    label="Also learn it together with someone at my level"
                    checked={one.study_together}
                    onChange={(study_together) => change({ study_together })}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {skills.length < 20 && (
          <Combobox
            label="Add a skill"
            hint="These are the skills of the six situations. Inside, you can choose from all of them."
            placeholder="Choose a skill"
            value={null}
            options={known.map((skill) => ({ value: skill.id, label: skill.name }))}
            taken={skills.map((one) => one.skill.id)}
            onChange={(chosen) => {
              const skill = known.find((one) => one.id === chosen?.value);
              if (skill)
                set({
                  skills: [
                    ...skills,
                    { skill, direction: "learn", level: 0, target_level: 2, study_together: false },
                  ],
                });
            }}
          />
        )}
      </section>

      <section aria-labelledby={`${id}-goals`}>
        <h3 id={`${id}-goals`}>Goals</h3>
        <ul className="guest-items">
          {goals.map((goal, i) => (
            <li key={i}>
              <TextArea
                label="Goal"
                aria-label={`Goal ${i + 1}`}
                rows={2}
                maxLength={280}
                value={goal.text}
                error={goal.text.trim() ? undefined : "Write the goal, or remove it"}
                onChange={(event) =>
                  set({ goals: changed(goals, i, { text: event.target.value }) })
                }
              />
              <div className="guest-fields">
                <Select
                  label="For the skill"
                  aria-label={`Skill for goal ${i + 1}`}
                  value={goal.skill.id}
                  options={known.map((skill) => ({ value: skill.id, label: skill.name }))}
                  onChange={(event) => {
                    const skill = known.find((one) => one.id === event.target.value);
                    if (skill) set({ goals: changed(goals, i, { skill }) });
                  }}
                />
                <Button look="text" onClick={() => set({ goals: without(goals, i) })}>
                  Remove goal
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {goals.length < 10 && known[0] && (
          <Button
            look="soft"
            icon="plus"
            onClick={() =>
              set({
                goals: [...goals, { text: "", skill: skills[0]?.skill ?? known[0]! }],
              })
            }
          >
            Add a goal
          </Button>
        )}
      </section>

      <section aria-labelledby={`${id}-week`}>
        <h3 id={`${id}-week`}>Free time</h3>
        <ul className="guest-items is-week">
          {week.map((slot, i) => (
            <li key={i}>
              <Select
                label="Day"
                hideLabel={i > 0}
                aria-label={`Day of free time ${i + 1}`}
                value={slot.weekday}
                options={DAYS.map((label, value) => ({ value, label }))}
                onChange={(event) =>
                  set({ week: changed(week, i, { weekday: Number(event.target.value) }) })
                }
              />
              <Select
                label="From"
                hideLabel={i > 0}
                aria-label={`Free time ${i + 1}, from`}
                value={slot.start}
                options={times(slot.start, (time) => time < slot.end)}
                onChange={(event) => set({ week: changed(week, i, { start: event.target.value }) })}
              />
              <Select
                label="Until"
                hideLabel={i > 0}
                aria-label={`Free time ${i + 1}, until`}
                value={slot.end}
                options={times(slot.end, (time) => time > slot.start)}
                onChange={(event) => set({ week: changed(week, i, { end: event.target.value }) })}
              />
              <IconButton
                icon="trash"
                label={`Remove ${DAYS[slot.weekday]} ${slot.start} to ${slot.end}`}
                onClick={() => set({ week: without(week, i) })}
              />
            </li>
          ))}
        </ul>
        <Button
          look="soft"
          icon="plus"
          disabled={week.length >= 70}
          onClick={() => {
            const free = DAYS.findIndex((_, day) => !week.some((slot) => slot.weekday === day));
            set({ week: [...week, { weekday: Math.max(free, 0), start: "18:00", end: "20:00" }] });
          }}
        >
          Add free time
        </Button>
        <Combobox
          label="Time zone"
          value={{ value: profile.time_zone, label: zoneName(profile.time_zone) }}
          options={ZONES.map((zone) => ({ value: zone, label: zoneName(zone) }))}
          onChange={(zone) => zone && set({ time_zone: zone.value })}
        />
      </section>

      <section aria-labelledby={`${id}-language`}>
        <h3 id={`${id}-language`}>Languages</h3>
        <MultiCombobox
          label="Languages this person can learn in"
          max={8}
          value={about.languages.map((one) => named(lists?.languages, one.code))}
          options={options(lists?.languages)}
          onChange={(all) =>
            setAbout({
              languages: all.map(
                ({ value }) =>
                  about.languages.find((one) => one.code === value) ?? {
                    code: value,
                    comfort: "comfortable",
                  },
              ),
            })
          }
        />
        {about.languages.map((one, i) => (
          <Select
            key={one.code}
            label={`How comfortable in ${named(lists?.languages, one.code).label}`}
            value={one.comfort}
            options={COMFORT}
            onChange={(event) =>
              setAbout({
                languages: changed(about.languages, i, {
                  comfort: event.target.value as Comfort,
                }),
              })
            }
          />
        ))}
        <Combobox
          label="Language for resources"
          optional
          value={
            about.resource_language ? named(lists?.languages, about.resource_language) : null
          }
          options={options(lists?.languages)}
          onChange={(one) => setAbout({ resource_language: one?.value ?? null })}
        />
        <Switch
          label="Only show people who share a language"
          checked={about.only_shared_language}
          onChange={(only_shared_language) => setAbout({ only_shared_language })}
        />
      </section>

      <section aria-labelledby={`${id}-studies`}>
        <h3 id={`${id}-studies`}>Studies and place</h3>
        <TextField
          label="Institution"
          optional
          maxLength={80}
          value={about.institution_name ?? ""}
          onChange={(event) => setAbout({ institution_name: event.target.value || null })}
        />
        <div className="guest-fields">
          <Select
            label="Department"
            empty="Not said"
            value={about.department ?? ""}
            options={options(lists?.departments) ?? []}
            onChange={(event) => setAbout({ department: event.target.value || null })}
          />
          <Select
            label="Semester"
            empty="Not said"
            value={about.semester ?? ""}
            options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `${i + 1}` }))}
            onChange={(event) => setAbout({ semester: Number(event.target.value) || null })}
          />
        </div>
        <div className="guest-fields">
          <Combobox
            label="Country"
            optional
            value={country ? named(lists?.countries, country) : null}
            options={options(lists?.countries)}
            onChange={(one) => setAbout({ country_code: one?.value ?? null })}
          />
          <TextField
            label="City"
            optional
            maxLength={80}
            value={about.city ?? ""}
            onChange={(event) => setAbout({ city: event.target.value || null })}
          />
        </div>
      </section>

      <section aria-labelledby={`${id}-how`}>
        <h3 id={`${id}-how`}>Interests and ways to study</h3>
        <MultiCombobox
          label="Interests"
          max={10}
          value={about.interests.map((code) => named(lists?.interests, code))}
          options={options(lists?.interests)}
          onChange={(all) => setAbout({ interests: all.map((one) => one.value) })}
        />
        <fieldset>
          <legend className="ui-label">Likes to study by</legend>
          {lists?.study_styles.map((style) => (
            <Checkbox
              key={style.code}
              label={style.name}
              checked={about.study_styles.includes(style.code)}
              onChange={(on) =>
                setAbout({
                  study_styles: on
                    ? [...about.study_styles, style.code]
                    : about.study_styles.filter((code) => code !== style.code),
                })
              }
            />
          ))}
        </fieldset>
        <Select
          label="Meets"
          empty="No preference"
          value={about.meeting_preference ?? ""}
          options={[
            { value: "online", label: "Online" },
            { value: "in_person", label: "In person" },
          ]}
          onChange={(event) =>
            setAbout({ meeting_preference: (event.target.value || null) as "online" | null })
          }
        />
        <Switch
          label="Show studies, place and languages to members of the club"
          checked={about.show_in_communities}
          onChange={(show_in_communities) => setAbout({ show_in_communities })}
        />
      </section>
    </div>
  );
}
