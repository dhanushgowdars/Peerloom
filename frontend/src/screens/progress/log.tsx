// The learning log: one entry a day, for today or yesterday. Only its writer can read it.
import { useState } from "react";
import { useSpaces } from "../../app/space";
import type { LogEntry, Progress, Resource } from "../../contracts";
import { put } from "../../lib/api";
import { useData } from "../../lib/data";
import { addDays } from "../../lib/time";
import type { MySkill, SkillRef } from "../../types";
import {
  Button,
  Buttons,
  Combobox,
  Dialog,
  Form,
  Icon,
  type Option,
  Panel,
  Segmented,
  SubmitButton,
  TextArea,
  TextField,
} from "../../ui";
import { restsIn } from "./calendar";
import { toDay, toText } from "./words";

export const lasting = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [
    hours && `${hours} ${hours === 1 ? "hour" : "hours"}`,
    rest && `${rest} minutes`,
  ]
    .filter(Boolean)
    .join(" ");
};

/** The one strong field: how the row of days stands, and what can be done today. */
export function Today({ data }: { data: Progress }) {
  const [open, setOpen] = useState(false);
  const { current, longest, active_today, grace_left } = data.streak;
  const rests = restsIn(data).size;
  const { log } = data;
  return (
    <Panel tone="butter" label="Today" className="progress-today">
      {current > 0 ? (
        <h2>
          <b>{current}</b> {current === 1 ? "day of learning" : "days in a row"}
        </h2>
      ) : (
        <h2 className="is-words">What did you learn today?</h2>
      )}
      <p>
        {current > 0
          ? grace_left
            ? "One day off in each week does not end the row. You still have this week's."
            : "One day off in each week does not end the row. This week's is used."
          : longest > 1
            ? `A new row can begin on any day. Your longest was ${longest} days.`
            : "A session, a finished lesson or a few words about 15 minutes of learning all count."}
        {rests > 0 &&
          ` ${rests === 1 ? "One day" : `${rests} days`} off in this row.`}
        {current > 0 &&
          longest > current &&
          ` Your longest row was ${longest} days.`}
      </p>
      {log ? (
        <div className="progress-entry">
          <p>
            <Icon name="check" size={18} />
            <b>
              Today: {lasting(log.minutes)}
              {log.skill && `, ${log.skill.name}`}
            </b>
          </p>
          {log.note && <p>{log.note}</p>}
        </div>
      ) : (
        active_today && (
          <p className="progress-counts">
            <Icon name="check" size={18} /> <b>Today counts already.</b>
          </p>
        )
      )}
      <Buttons>
        <Button look="ink" icon="edit" onClick={() => setOpen(true)}>
          {log ? "Change what I wrote" : "Write what I learned"}
        </Button>
      </Buttons>
      <Dialog open={open} onClose={() => setOpen(false)} title="What I learned">
        <LogForm data={data} close={() => setOpen(false)} />
      </Dialog>
    </Panel>
  );
}

const PRESETS = ["15", "30", "60", "90"] as const;

function LogForm({ data, close }: { data: Progress; close: () => void }) {
  const yesterday = toText(addDays(toDay(data.today), -1));
  const [day, setDay] = useState(data.today);
  const { log } = data;
  const had = data.days.find((one) => one.day === day)?.kinds.includes("log");
  return (
    <div className="progress-log">
      <Segmented
        wide
        label="Which day"
        value={day}
        onChange={setDay}
        options={[
          { value: data.today, label: "Today" },
          { value: yesterday, label: "Yesterday" },
        ]}
      />
      {day === yesterday && had && (
        <p className="progress-warns">
          <Icon name="info" size={18} />
          You wrote something for yesterday. It cannot be shown here, and what
          you save now replaces it.
        </p>
      )}
      <Entry
        key={day}
        day={day}
        log={day === data.today ? log : null}
        close={close}
      />
    </div>
  );
}

function Entry({
  day,
  log,
  close,
}: {
  day: string;
  log: LogEntry | null;
  close: () => void;
}) {
  const { space } = useSpaces();
  const mine = useData<{ items: MySkill[] }>(space && `${space.api}/me/skills`);
  // Without a community, the skills are those that lessons exist for.
  const others = useData<{ items: Resource[] }>(space ? null : "/resources");
  const [minutes, setMinutes] = useState(String(log?.minutes ?? 30));
  const [skill, setSkill] = useState<Option | null>(
    log?.skill ? { value: log.skill.id, label: log.skill.name } : null,
  );
  const skills = new Map<string, SkillRef>();
  for (const one of mine.data?.items ?? others.data?.items ?? [])
    skills.set(one.skill.id, one.skill);
  return (
    <Form
      action={async (sent) => {
        await put(`/me/learning-log/${day}`, {
          minutes: Number(minutes),
          skill_id: skill?.value ?? null,
          note: String(sent.get("note") ?? "").trim() || null,
        });
        close();
      }}
      done="Saved."
      keep
    >
      <div className="progress-minutes">
        <TextField
          name="minutes"
          label="Minutes"
          hint="From 15 to 720"
          type="number"
          inputMode="numeric"
          min={15}
          max={720}
          required
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
        <Segmented
          label="Or choose"
          value={minutes as (typeof PRESETS)[number]}
          onChange={setMinutes}
          options={PRESETS.map((value) => ({ value, label: value }))}
        />
      </div>
      <Combobox
        label="Skill"
        name="skill_id"
        optional
        placeholder="Choose a skill"
        value={skill}
        onChange={setSkill}
        options={[...skills.values()].map((one) => ({
          value: one.id,
          label: one.name,
        }))}
      />
      <TextArea
        name="note"
        label="What was it about?"
        hint="Only you can read this."
        optional
        maxLength={280}
        defaultValue={log?.note ?? ""}
      />
      <Buttons>
        <SubmitButton>Save</SubmitButton>
        <Button look="soft" onClick={close}>
          Go back
        </Button>
      </Buttons>
      <p className="soft progress-small">
        One entry a day, for today or yesterday. You can change it, but not take
        it back. The first one of a day gives 5 XP.
      </p>
    </Form>
  );
}
