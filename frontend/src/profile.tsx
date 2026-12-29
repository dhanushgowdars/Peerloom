import { all, get, patch, post, put, remove } from "./api";
import type { Goal, MySkill, SkillRef, Slot, Space, Week } from "./types";
import { Act, Confirm, DAYS, Form, HERE, LEVELS, LevelField, Show, useLoad } from "./ui";

export function useSkillList(space: Space) {
  return useLoad(() => all<SkillRef>(`/spaces/${space.id}/skills`), [space.id]);
}

export function SkillField(props: {
  skills: SkillRef[];
  name?: string;
  label?: string;
  any?: string;
  value?: string;
}) {
  return (
    <label>
      {props.label ?? "Skill"}
      <select name={props.name ?? "skill"} required={!props.any} defaultValue={props.value ?? ""}>
        <option value="">{props.any ?? "Choose a skill"}</option>
        {props.skills.map((skill) => (
          <option key={skill.id} value={skill.id}>
            {skill.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const nothing = async () => null;

export function ProfilePage({ space }: { space: Space }) {
  const list = useSkillList(space);
  return (
    <Show of={list}>
      {(skills) => (
        <>
          <Skills space={space} skills={skills} />
          <Goals space={space} skills={skills} />
          <FreeTime space={space} />
        </>
      )}
    </Show>
  );
}

function Skills({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const path = `/spaces/${space.id}/me/skills`;
  const mine = useLoad(() => get<{ items: MySkill[] }>(path), [path]);
  const row = (held: MySkill) => (
    <li key={held.id}>
      {held.skill.name}: {LEVELS[held.level]}
      {held.target_level !== null && `, aiming for ${LEVELS[held.target_level]}`}
      {held.direction === "teach" &&
        (held.open_to_requests ? ", open to requests" : ", not open to requests")}{" "}
      {held.direction === "teach" && (
        <Act
          act={async () => {
            await patch(`${path}/${held.id}`, { open_to_requests: !held.open_to_requests });
            await mine.reload();
          }}
        >
          {held.open_to_requests ? "Stop taking requests" : "Take requests"} for {held.skill.name}
        </Act>
      )}
      <Confirm
        open={`Remove ${held.skill.name}`}
        title={`Remove ${held.skill.name}?`}
        confirm={`Remove ${held.skill.name}`}
        prepare={nothing}
        body={() => <p>Your level for this skill will be deleted. Sessions stay as they are.</p>}
        act={async () => {
          await remove(`${path}/${held.id}`);
          await mine.reload();
        }}
      />
    </li>
  );
  return (
    <>
      <h2>Skills</h2>
      <p>Levels are what you say about yourself. Members of this space can see them.</p>
      <Show of={mine}>
        {({ items }) => (
          <>
            {(["teach", "learn"] as const).map((direction) => {
              const some = items.filter((held) => held.direction === direction);
              return (
                <section key={direction}>
                  <h3>{direction === "teach" ? "I can teach" : "I want to learn"}</h3>
                  {some.length ? <ul>{some.map(row)}</ul> : <p>None yet.</p>}
                </section>
              );
            })}
          </>
        )}
      </Show>
      <h3>Add a skill I can teach</h3>
      <Form
        label="Add to teach"
        submit={async (v) => {
          await post(path, {
            skill_id: v.text("skill"),
            direction: "teach",
            level: v.number("level"),
            open_to_requests: v.checked("open"),
          });
          await mine.reload();
        }}
      >
        <SkillField skills={skills} label="Skill to teach" />
        <LevelField name="level" label="My level" from={1} value={2} />
        <label>
          <input type="checkbox" name="open" defaultChecked /> People may ask me to teach it
        </label>
      </Form>
      <h3>Add a skill I want to learn</h3>
      <Form
        label="Add to learn"
        submit={async (v) => {
          await post(path, {
            skill_id: v.text("skill"),
            direction: "learn",
            level: v.number("level"),
            target_level: v.number("target"),
          });
          await mine.reload();
        }}
      >
        <SkillField skills={skills} label="Skill to learn" />
        <LevelField name="level" label="My level now" />
        <LevelField name="target" label="The level I want" from={1} value={2} />
      </Form>
    </>
  );
}

function Goals({ space, skills }: { space: Space; skills: SkillRef[] }) {
  const path = `/spaces/${space.id}/me/goals`;
  const goals = useLoad(() => get<{ items: Goal[] }>(path), [path]);
  return (
    <>
      <h2>Goals</h2>
      <p>Only you can read these. They are used to explain suggestions to you.</p>
      <Show of={goals}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((goal) => (
                <li key={goal.id}>
                  {goal.text} ({goal.skill.name}
                  {goal.target_date && `, by ${goal.target_date}`}, {goal.status}){" "}
                  {goal.status === "active" && (
                    <Act
                      act={async () => {
                        await patch(`${path}/${goal.id}`, { status: "achieved" });
                        await goals.reload();
                      }}
                    >
                      Mark as achieved
                    </Act>
                  )}
                  <Confirm
                    open="Delete goal"
                    title="Delete this goal?"
                    confirm="Delete this goal"
                    prepare={nothing}
                    body={() => <p>“{goal.text}” will be deleted.</p>}
                    act={async () => {
                      await remove(`${path}/${goal.id}`);
                      await goals.reload();
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p>No goals yet.</p>
          )
        }
      </Show>
      <Form
        label="Add goal"
        submit={async (v) => {
          await post(path, {
            text: v.text("text"),
            skill_id: v.text("skill"),
            target_date: v.optional("date"),
          });
          await goals.reload();
        }}
      >
        <label>
          Goal <input name="text" required maxLength={280} />
        </label>
        <SkillField skills={skills} label="Skill for this goal" />
        <label>
          By (optional) <input name="date" type="date" />
        </label>
      </Form>
    </>
  );
}

function FreeTime({ space }: { space: Space }) {
  const path = `/spaces/${space.id}/me`;
  const week = useLoad(() => get<Week>(`${path}/availability`), [path]);
  const own = useLoad(() => get<{ weekly_limit: number }>(path), [path]);
  async function save(slots: Slot[], time_zone: string) {
    await put(`${path}/availability`, { slots, time_zone });
    await week.reload();
  }
  return (
    <>
      <h2>Free time each week</h2>
      <p>
        Someone you could help, or who could help you, sees up to three times when you are both
        free. By changing their own week again and again, a person could work out most of yours. If
        you do not want that, leave your week empty. You are still suggested, without times.
      </p>
      <Show of={week}>
        {({ slots, time_zone }) => (
          <>
            {slots.length ? (
              <>
                <ul>
                  {slots.map((slot) => (
                    <li key={`${slot.weekday}${slot.start}`}>
                      {DAYS[slot.weekday]} {slot.start} to {slot.end}{" "}
                      <Act act={() => save(slots.filter((s) => s !== slot), time_zone)}>
                        Remove {DAYS[slot.weekday]} {slot.start}
                      </Act>
                    </li>
                  ))}
                </ul>
                <p>These times are in {time_zone}.</p>
                <Confirm
                  open="Clear my week"
                  title="Clear your week?"
                  confirm="Clear my week"
                  prepare={nothing}
                  body={() => <p>All {slots.length} times will be removed.</p>}
                  act={() => save([], time_zone)}
                />
              </>
            ) : (
              <p>Your week is empty.</p>
            )}
            <Form
              label="Add free time"
              submit={(v) =>
                save(
                  [
                    ...slots,
                    { weekday: v.number("day"), start: v.text("start"), end: v.text("end") },
                  ],
                  slots.length ? time_zone : HERE,
                )
              }
            >
              <label>
                Day
                <select name="day">
                  {DAYS.map((day, number) => (
                    <option key={day} value={number}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From <input name="start" type="time" required />
              </label>
              <label>
                Until <input name="end" type="time" required />
              </label>
            </Form>
          </>
        )}
      </Show>
      <h2>How much I teach</h2>
      <Show of={own}>
        {({ weekly_limit }) => (
          <Form
            label="Save limit"
            keep
            submit={(v) => patch(path, { weekly_limit: v.number("limit") })}
          >
            <label>
              Most sessions I teach in a week
              <input name="limit" type="number" min={1} max={20} defaultValue={weekly_limit} />
            </label>
          </Form>
        )}
      </Show>
    </>
  );
}
