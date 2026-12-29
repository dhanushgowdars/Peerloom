// Choosing a skill, and saying where one stands. Each choice is saved at once.
import { useState } from "react";
import { useAction } from "../../lib/action";
import { patch, post, remove } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { LEVELS } from "../../lib/names";
import type { MySkill } from "../../types";
import {
  Button,
  Combobox,
  ConfirmDialog,
  LevelMeter,
  type Option,
  Refused,
  say,
  Switch,
} from "../../ui";
import { Pills } from "./pills";
import { useSaving } from "./saving";

export type Listed = { id: string; name: string; area: string };
export const useSkillList = (api: string | null) => useAll<Listed>(api && `${api}/skills`);
export const useMySkills = (api: string | null) =>
  useData<{ items: MySkill[] }>(api && `${api}/me/skills`);
type Mine = ReturnType<typeof useMySkills>;

/** Search the list. What is on this side already cannot be chosen again. */
export function SkillPicker(props: {
  api: string;
  label: string;
  hideLabel?: boolean;
  hint?: string;
  taken?: MySkill[];
  value?: Option | null;
  onPick: (skill: Option) => void;
}) {
  const list = useSkillList(props.api);
  const options = list.data?.map((one) => ({ value: one.id, label: one.name, group: one.area }));
  options?.sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
  return (
    <>
      <Combobox
        label={props.label}
        hideLabel={props.hideLabel}
        hint={props.hint}
        placeholder="Search for a skill"
        options={options}
        taken={props.taken?.map((held) => held.skill.id)}
        value={props.value ?? null}
        onChange={(chosen) => chosen && props.onPick(chosen)}
      />
      <Refused error={list.error} />
    </>
  );
}

/** Someone new is "new to it" and aims for "working", and can change both. */
export const learn = (api: string, skill: string) =>
  post<MySkill>(`${api}/me/skills`, {
    skill_id: skill,
    direction: "learn",
    level: 0,
    target_level: 2,
    study_together: false,
  });

/** `quiet`: the page itself shows what was added. */
export function useAdding(api: string, mine: Mine, quiet = false) {
  const action = useAction();
  const add = (act: () => Promise<MySkill>) =>
    action.run(async () => {
      const added = await act();
      await mine.reload();
      if (!quiet) say(`${added.skill.name} added.`);
    });
  return {
    ...action,
    learn: (skill: string) => add(() => learn(api, skill)),
    teach: (skill: string, level: number) =>
      add(() =>
        post<MySkill>(`${api}/me/skills`, { skill_id: skill, direction: "teach", level }),
      ),
  };
}

const levels = LEVELS.map((label, value) => ({ value, label }));

/** Where someone is, where they want to be, and with whom. */
export function SkillEditor({ held, api, mine }: { held: MySkill; api: string; mine: Mine }) {
  const { shown, change, error } = useSaving<MySkill>(held, async (part) => {
    await patch(`${api}/me/skills/${held.id}`, part);
    await mine.reload();
  });
  const skill = shown ?? held;
  const teach = held.direction === "teach";
  return (
    <div className="profile-skill-edit">
      <Pills
        legend={teach ? "How well do you know it?" : "Where are you now?"}
        options={teach ? levels.slice(1) : levels.slice(0, 3)}
        value={skill.level}
        onChange={(level) =>
          void change(
            teach || (skill.target_level ?? 0) > level
              ? { level }
              : { level, target_level: level + 1 },
          )
        }
      />
      {teach ? (
        <Switch
          label="People may ask me to teach it"
          hint={skill.open_to_requests ? undefined : "Off: it is not suggested to anyone."}
          checked={skill.open_to_requests}
          onChange={(on) => void change({ open_to_requests: on })}
        />
      ) : (
        <>
          <Pills
            legend="Where do you want to get to?"
            options={levels.slice(1).map((one) => ({ ...one, disabled: one.value <= skill.level }))}
            value={skill.target_level}
            onChange={(target_level) => void change({ target_level })}
          />
          <Switch
            label="I would like to learn this with someone who is also learning it"
            checked={skill.study_together ?? false}
            onChange={(on) => void change({ study_together: on })}
          />
        </>
      )}
      <Refused error={error} />
    </div>
  );
}

/** After a skill is chosen: how well, in one press. */
export function TeachLevel(props: {
  skill: Option;
  busy: boolean;
  onPick: (level: number) => void;
  onCancel: () => void;
}) {
  return (
    <div className="profile-teach-level" role="group" aria-label={`Your level in ${props.skill.label}`}>
      <p>
        How well do you know <b>{props.skill.label}</b>?
      </p>
      <div>
        {levels.slice(1).map((one) => (
          <Button
            key={one.value}
            autoFocus={one.value === 1}
            look="soft"
            busy={props.busy}
            onClick={() => props.onPick(one.value)}
          >
            {one.label}
          </Button>
        ))}
        <Button look="text" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** One skill in a list. Its editor opens in its place. */
export function SkillRow(props: {
  held: MySkill;
  api: string;
  mine: Mine;
  fixed?: boolean;
  open?: boolean;
}) {
  const { held, api, mine, fixed } = props;
  const [open, setOpen] = useState(props.open ?? false);
  const { name } = held.skill;
  const teach = held.direction === "teach";
  return (
    <li className={open ? "profile-skill is-open" : "profile-skill"} aria-label={name}>
      <div className="profile-skill-top">
        <div>
          <h3>{name}</h3>
          <LevelMeter level={held.level} target={held.target_level} />
          {held.study_together && <small>With someone who is also learning it</small>}
          {teach && !held.open_to_requests && <small>Not open to requests now</small>}
        </div>
        {!fixed && (
          <Button
            look="text"
            aria-expanded={open}
            aria-label={open ? `Close ${name}` : `Change ${name}`}
            onClick={() => setOpen(!open)}
          >
            {open ? "Close" : "Change"}
          </Button>
        )}
      </div>
      {open && !fixed && (
        <>
          <SkillEditor held={held} api={api} mine={mine} />
          <ConfirmDialog
            open={(start) => (
              <Button look="text" onClick={start}>
                Remove {name}
              </Button>
            )}
            title={`Remove ${name}?`}
            body={() => (
              <p>Your level for this skill will be deleted. Sessions stay as they are.</p>
            )}
            confirm={`Remove ${name}`}
            act={async () => {
              await remove(`${api}/me/skills/${held.id}`);
              say(`${name} removed.`);
            }}
          />
        </>
      )}
    </li>
  );
}
