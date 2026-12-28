// Forms for asking someone, used from suggestions, people and cancelled sessions.
import { all, get, post } from "./api";
import type { Member, MySkill, Reason, Ref, SkillRef, Space } from "./types";
import { Form, HERE, Show, toField, useLoad, zoneName } from "./ui";

export function TimeFields(props: {
  name?: string;
  label: string;
  start?: Date;
  minutes?: number;
}) {
  const name = props.name ?? "";
  return (
    <div className="row">
      <label>
        {props.label}
        <small>In {zoneName(HERE)} time</small>
        <input
          name={`${name}start`}
          type="datetime-local"
          required
          defaultValue={props.start && toField(props.start)}
        />
      </label>
      <label>
        Minutes
        <input
          name={`${name}minutes`}
          type="number"
          min={15}
          max={180}
          required
          defaultValue={props.minutes ?? 60}
        />
      </label>
    </div>
  );
}

/** Compare the clocks, not the names. Browsers call Asia/Kolkata by its older name. */
export function sameClock(zone: string): boolean {
  const read = (timeZone: string, month: number) =>
    new Date(Date.now() + month * 30 * 24 * 3_600_000).toLocaleString("en-GB", { timeZone });
  return [0, 3, 6, 9].every((month) => read(zone, month) === read(HERE, month));
}

/** The next date of a shared time. Only possible when this browser uses the same time zone. */
export function nextShared(reasons: Reason[], zone: string): Date | undefined {
  const slot = reasons.find((reason) => reason.code === "shared_time")?.times[0];
  if (!slot || !sameClock(zone)) return undefined;
  const [hour = 0, minute = 0] = slot.start.split(":").map(Number);
  const next = new Date();
  next.setHours(hour, minute, 0, 0);
  next.setDate(next.getDate() + ((slot.weekday - ((next.getDay() + 6) % 7) + 7) % 7));
  if (next.getTime() < Date.now()) next.setDate(next.getDate() + 7);
  return next;
}

const sent = (space: Space) => () => {
  location.hash = `#/space/${space.id}/requests`;
};

export function AskForm(props: {
  space: Space;
  to: Ref;
  skill: SkillRef;
  start?: Date;
  minutes?: number;
}) {
  const { space, to, skill } = props;
  return (
    <Form
      label={`Send request to ${to.display_name}`}
      done="Request sent."
      submit={(v) =>
        post(`/spaces/${space.id}/requests`, {
          to: to.id,
          skill_id: skill.id,
          starts_at: v.moment("start"),
          minutes: v.number("minutes"),
          message: v.optional("message"),
        }).then(sent(space))
      }
    >
      <TimeFields
        label={`When to learn ${skill.name}`}
        start={props.start}
        minutes={props.minutes}
      />
      <label>
        Message (optional)
        <small>Only {to.display_name} can read it.</small>
        <textarea name="message" maxLength={280} />
      </label>
    </Form>
  );
}

export function SwapForm(props: { space: Space; to: Ref; skill: SkillRef; start?: Date }) {
  const { space, to, skill } = props;
  const mine = useLoad(async () => {
    const [skills, theirs] = await Promise.all([
      get<{ items: MySkill[] }>(`/spaces/${space.id}/me/skills`),
      get<{ skills: MySkill[] }>(`/spaces/${space.id}/members/${to.id}`),
    ]);
    const wanted = theirs.skills.filter((s) => s.direction === "learn").map((s) => s.skill.id);
    return skills.items.filter((s) => s.direction === "teach" && wanted.includes(s.skill.id));
  }, [space.id, to.id]);
  return (
    <Show of={mine}>
      {(items) => (
        <Form
          label={`Propose this swap to ${to.display_name}`}
          done="Swap proposed."
          submit={(v) =>
            post(`/spaces/${space.id}/swaps`, {
              to: to.id,
              learn: {
                skill_id: skill.id,
                starts_at: v.moment("learn-start"),
                minutes: v.number("learn-minutes"),
              },
              teach: {
                skill_id: v.text("teach"),
                starts_at: v.moment("teach-start"),
                minutes: v.number("teach-minutes"),
              },
              message: v.optional("message"),
            }).then(sent(space))
          }
        >
          <p className="soft">
            Two sessions, agreed together. If the answer is no, neither is booked.
          </p>
          <TimeFields name="learn-" label={`When you learn ${skill.name}`} start={props.start} />
          <label>
            You teach
            <select name="teach" required>
              {items.map((held) => (
                <option key={held.id} value={held.skill.id}>
                  {held.skill.name}
                </option>
              ))}
            </select>
          </label>
          <TimeFields name="teach-" label="When you teach" />
          <label>
            Message (optional)
            <small>Only {to.display_name} can read it.</small>
            <textarea name="message" maxLength={280} />
          </label>
        </Form>
      )}
    </Show>
  );
}

export function usePeople(space: Space) {
  return useLoad(() => all<Member>(`/spaces/${space.id}/members`), [space.id]);
}
