import { useState } from "react";
import { all, get, patch, post, remove } from "./api";
import { Icon } from "./icons";
import type { Goal, Graph, MySkill, SkillRef, Space, Suggestions, Week } from "./types";
import { Act, Confirm, count, Empty, Form, LevelField, PageHead, say, Show, useLoad } from "./ui";
import { Level, PersonSwatch } from "./weave";
import { WeekPainter } from "./week";

export function useSkillList(space: Space) {
  return useLoad(() => all<SkillRef>(`/spaces/${space.id}/skills`), [space.id]);
}

export function SkillField(props: { skills: SkillRef[]; label?: string }) {
  return (
    <label>
      {props.label ?? "Skill"}
      <select name="skill" required defaultValue="">
        <option value="">Choose a skill</option>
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
  // Counts every change, so that the preview beside the page is read again.
  const [changes, setChanges] = useState(0);
  const changed = () => setChanges((n) => n + 1);
  return (
    <>
      <PageHead title="My skills and time">
        <p className="soft">
          Suggestions are based on this. Members of {space.name} can see your skills and levels.
        </p>
      </PageHead>
      <div className="profile-cols">
        <div>
          <Show of={list}>
            {(skills) => (
              <>
                <Skills space={space} skills={skills} changed={changed} />
                <Goals space={space} skills={skills} changed={changed} />
              </>
            )}
          </Show>
          <FreeTime space={space} changed={changed} />
        </div>
        <Reach space={space} changes={changes} />
      </div>
    </>
  );
}

type Part = { space: Space; changed: () => void };

/** Who these skills reach now, in both directions. */
function Reach({ space, changes }: { space: Space; changes: number }) {
  const base = `#/space/${space.id}`;
  const reach = useLoad(async () => {
    const [teachers, learners] = await Promise.all([
      get<Suggestions>(`/spaces/${space.id}/suggestions?limit=6`),
      get<Graph>(`/spaces/${space.id}/graph?lens=help_others&limit=6`),
    ]);
    return {
      teachers: { people: teachers.items.map((item) => item.person), total: teachers.total },
      learners: { people: learners.people, total: learners.people_total },
    };
  }, [space.id, changes]);
  const row = (
    title: string,
    { people, total }: { people: { id: string; display_name: string }[]; total: number },
    none: string,
  ) => (
    <div>
      <h3>{title}</h3>
      {total ? (
        <>
          <ul className="faces">
            {people.map((person) => (
              <li key={person.id}>
                <a
                  href={`${base}/people/${person.id}`}
                  aria-label={person.display_name}
                  title={person.display_name}
                >
                  <PersonSwatch person={person} size={40} />
                </a>
              </li>
            ))}
          </ul>
          <p className="soft small-text">{count(total, "person", "people")} now</p>
        </>
      ) : (
        <p className="soft small-text">{none}</p>
      )}
    </div>
  );
  return (
    <aside className="reach panel">
      <h2>Who this reaches</h2>
      <Show of={reach}>
        {({ teachers, learners }) => (
          <>
            {row("Could teach you", teachers, "Nobody yet. Add a skill you want to learn.")}
            {row("You could help", learners, "Nobody yet. Add a skill you can teach.")}
            {teachers.total > 0 && (
              <a className="btn main" href={`${base}/find`}>
                Find people
              </a>
            )}
          </>
        )}
      </Show>
    </aside>
  );
}

function Skills({ space, skills, changed }: Part & { skills: SkillRef[] }) {
  const path = `/spaces/${space.id}/me/skills`;
  const mine = useLoad(() => get<{ items: MySkill[] }>(path), [path]);
  const [adding, setAdding] = useState<"teach" | "learn">();
  const after = async () => {
    await mine.reload();
    changed();
  };
  const row = (held: MySkill) => (
    <li key={held.id} className="my-skill" aria-label={held.skill.name}>
      <div>
        <b>{held.skill.name}</b>
        <Level level={held.level} target={held.target_level} />
      </div>
      <div className="actions">
        {held.direction === "teach" && (
          <Act
            small
            kind="text"
            act={async () => {
              await patch(`${path}/${held.id}`, { open_to_requests: !held.open_to_requests });
              say(
                held.open_to_requests
                  ? `Nobody can ask you about ${held.skill.name} now.`
                  : `People can ask you about ${held.skill.name}.`,
              );
              await after();
            }}
          >
            {held.open_to_requests ? "Stop taking requests" : "Take requests"}
            <span className="unseen"> for {held.skill.name}</span>
          </Act>
        )}
        <Confirm
          small
          kind="text"
          open={`Remove ${held.skill.name}`}
          title={`Remove ${held.skill.name}?`}
          confirm={`Remove ${held.skill.name}`}
          prepare={nothing}
          body={() => <p>Your level for this skill will be deleted. Sessions stay as they are.</p>}
          act={async () => {
            await remove(`${path}/${held.id}`);
            await after();
          }}
        />
      </div>
      {held.direction === "teach" && !held.open_to_requests && (
        <p className="soft small-text">Not open to requests, so it is not suggested to anyone.</p>
      )}
    </li>
  );
  const add = (direction: "teach" | "learn", values: Record<string, unknown>) =>
    post(path, { direction, ...values }).then(after);
  return (
    <Show of={mine}>
      {({ items }) => {
        const side = (direction: "teach" | "learn") => {
          const some = items.filter((held) => held.direction === direction);
          const teach = direction === "teach";
          // An empty side opens with its form, because that is the next thing to do.
          const open = adding === direction || !some.length;
          return (
            <section className={`side-of ${direction}`}>
              <h2>{teach ? "I can teach" : "I want to learn"}</h2>
              {some.length > 0 && <ul>{some.map(row)}</ul>}
              {some.length > 0 && (
                <button
                  type="button"
                  className="btn quiet small"
                  aria-expanded={open}
                  onClick={() => setAdding(open ? undefined : direction)}
                >
                  <Icon name={open ? "close" : "plus"} size={18} />
                  {teach ? "Add a skill to teach" : "Add a skill to learn"}
                </button>
              )}
              {open &&
                (teach ? (
                  <Form
                    label="Add to teach"
                    done="Skill added."
                    submit={(v) =>
                      add("teach", {
                        skill_id: v.text("skill"),
                        level: v.number("level"),
                        open_to_requests: v.checked("open"),
                      })
                    }
                  >
                    <SkillField skills={skills} label="Skill to teach" />
                    <LevelField name="level" label="My level" from={1} value={2} />
                    <label className="choice">
                      <input type="checkbox" name="open" defaultChecked />
                      People may ask me to teach it
                    </label>
                  </Form>
                ) : (
                  <Form
                    label="Add to learn"
                    done="Skill added."
                    submit={(v) =>
                      add("learn", {
                        skill_id: v.text("skill"),
                        level: v.number("level"),
                        target_level: v.number("target"),
                      })
                    }
                  >
                    <SkillField skills={skills} label="Skill to learn" />
                    <LevelField name="level" label="My level now" />
                    <LevelField name="target" label="The level I want" from={1} value={2} />
                  </Form>
                ))}
            </section>
          );
        };
        return (
          <div className="two-sides">
            {side("learn")}
            {side("teach")}
          </div>
        );
      }}
    </Show>
  );
}

const GOAL_WORDS: Record<Goal["status"], string> = {
  active: "",
  achieved: "Achieved",
  dropped: "Dropped",
};

function Goals({ space, skills, changed }: Part & { skills: SkillRef[] }) {
  const path = `/spaces/${space.id}/me/goals`;
  const goals = useLoad(() => get<{ items: Goal[] }>(path), [path]);
  const after = async () => {
    await goals.reload();
    changed();
  };
  return (
    <section>
      <h2>Goals</h2>
      <p className="soft">
        <Icon name="lock" size={16} /> Only you can read these. They are used to explain suggestions
        to you.
      </p>
      <Show of={goals}>
        {({ items }) =>
          items.length ? (
            <ul className="rows">
              {items.map((goal) => (
                <li key={goal.id} className="goal">
                  <div>
                    <b>{goal.text}</b>
                    <p className="soft small-text">
                      {goal.skill.name}
                      {goal.target_date &&
                        `, by ${new Date(`${goal.target_date}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}
                      {GOAL_WORDS[goal.status] && `. ${GOAL_WORDS[goal.status]}`}
                    </p>
                  </div>
                  <div className="actions">
                    {goal.status === "active" && (
                      <Act
                        small
                        icon="check"
                        act={async () => {
                          await patch(`${path}/${goal.id}`, { status: "achieved" });
                          say("Goal achieved.");
                          await after();
                        }}
                      >
                        Mark as achieved
                      </Act>
                    )}
                    <Confirm
                      small
                      kind="text"
                      open="Delete goal"
                      title="Delete this goal?"
                      confirm="Delete this goal"
                      prepare={nothing}
                      body={() => <p>“{goal.text}” will be deleted.</p>}
                      act={async () => {
                        await remove(`${path}/${goal.id}`);
                        await after();
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No goals yet." />
          )
        }
      </Show>
      <Form
        label="Add goal"
        kind="quiet"
        done="Goal added."
        submit={async (v) => {
          await post(path, {
            text: v.text("text"),
            skill_id: v.text("skill"),
            target_date: v.optional("date"),
          });
          await after();
        }}
      >
        <label>
          Goal
          <input name="text" required maxLength={280} />
        </label>
        <div className="row">
          <SkillField skills={skills} label="Skill for this goal" />
          <label>
            By (optional)
            <input name="date" type="date" />
          </label>
        </div>
      </Form>
    </section>
  );
}

function FreeTime({ space, changed }: Part) {
  const path = `/spaces/${space.id}/me`;
  const week = useLoad(() => get<Week>(`${path}/availability`), [path]);
  const own = useLoad(() => get<{ weekly_limit: number }>(path), [path]);
  return (
    <>
      <section>
        <h2>Free time each week</h2>
        <Show of={week}>
          {(data) => <WeekPainter path={`${path}/availability`} week={data} onSaved={changed} />}
        </Show>
        <div className="note">
          <Icon name="lock" />
          <p>
            Someone you could help, or who could help you, sees up to three times when you are both
            free. By changing their own week again and again, a person could work out most of yours.
            If you do not want that, leave your week empty. You are still suggested, without times.
          </p>
        </div>
      </section>
      <section>
        <h2>How much I teach</h2>
        <Show of={own}>
          {({ weekly_limit }) => (
            <Form
              label="Save limit"
              kind="quiet"
              className="inline-form"
              keep
              done="Limit saved."
              submit={(v) => patch(path, { weekly_limit: v.number("limit") })}
            >
              <label>
                Most sessions I teach in a week
                <input
                  name="limit"
                  type="number"
                  min={1}
                  max={20}
                  defaultValue={weekly_limit}
                  required
                />
              </label>
            </Form>
          )}
        </Show>
      </section>
    </>
  );
}
