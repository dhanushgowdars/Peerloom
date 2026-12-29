// People of my community, or my partner in a pair.
import { useMemo } from "react";
import { go, useRoute } from "../../app/routes";
import { type Place, useLinks } from "../../app/space";
import type { LearnerProfile } from "../../contracts";
import { useAction } from "../../lib/action";
import { patch, put, withQuery } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { count, firstName } from "../../lib/names";
import type { MySkill, Request, SkillRef, Suggestions } from "../../types";
import {
  Button,
  Combobox,
  Icon,
  LinkButton,
  type Option,
  Refused,
  say,
  Show,
  Skeleton,
  Switch,
} from "../../ui";
import { Choices, choose, useKind } from "./choices";
import { Explorer, Frame, skillNames } from "./explorer";
import { type Fit, fromSuggestions, givesOf } from "./fit";
import { gapWords, Nobody } from "./nobody";
import { OpenSeats } from "./seats";

/** Where a skill is chosen from: what I want first, then everything of this community. */
export function skillOptions(wanted: SkillRef[], all: SkillRef[]): Option[] {
  const mine = new Set(wanted.map((one) => one.id));
  return [
    ...wanted.map((one) => ({ value: one.id, label: one.name, group: "What I want to learn" })),
    ...all
      .filter((one) => !mine.has(one.id))
      .map((one) => ({ value: one.id, label: one.name, group: "Any other skill" })),
  ];
}

export function InCommunity({ space }: { space: Place }) {
  const { arg, query } = useRoute();
  const links = useLinks();
  const asked = useKind();
  // Between two people there is nobody to choose from.
  const kind = space.isPair ? "any" : asked;
  const skill = space.isPair ? "" : (query.get("skill") ?? arg ?? "");
  const held = useData<{ items: MySkill[] }>(`${space.api}/me/skills`);
  const skills = useAll<SkillRef>(`${space.api}/skills`);
  const found = useData<Suggestions>(
    withQuery(`${space.api}/suggestions`, { relationship: kind, skill_id: skill, limit: 100 }),
  );
  const sent = useAll<Request>(`${space.api}/requests?box=sent`);
  const mine = held.data?.items ?? [];
  const wanted = mine.filter((one) => one.direction === "learn");
  const options = useMemo(
    () => skillOptions(wanted.map((one) => one.skill), skills.data ?? []),
    [held.data, skills.data],
  );
  const chosen = options.find((one) => one.value === skill) ?? null;
  const pick = (next: Option | null) => {
    // An older address keeps the skill in its path, where a query cannot remove it.
    if (arg) go(links.discover({ skill: next?.value, kind: kind === "any" ? "" : kind }));
    else choose({ skill: next?.value });
  };
  const choices = (
    <Choices used={skill ? 1 : 0} noView={found.data?.items.length === 0}>
      <Combobox
        label="Skill"
        hideLabel
        optional
        placeholder="Any skill I want"
        options={skills.data ? options : undefined}
        value={chosen}
        onChange={pick}
      />
    </Choices>
  );

  return (
    <>
      <Frame head={!space.isPair && choices}>
        <Show of={found} waiting={<Skeleton shape="page" times={2} />}>
          {(data) => {
            const fits = fromSuggestions(data.items);
            if (!fits.length)
              return (
                <Nobody space={space} data={data} kind={kind} skill={chosen?.label} mine={mine} />
              );
            return (
              <Explorer
                fits={fits}
                mine={mine}
                missing={data.gaps.map((gap) => gap.skill)}
                zone={data.time_zone}
                actions={(fit) => (
                  <AskActions
                    fit={fit}
                    readOnly={space.ended}
                    waiting={sent.data?.some(
                      (one) =>
                        one.status === "pending" &&
                        one.recipient.id === fit.person.id &&
                        one.skill.id === fit.taught.id,
                    )}
                  />
                )}
                foot={
                  <div className="discover-notes">
                    {data.gaps.map((gap) => (
                      <p key={gap.skill.id}>
                        <Icon name="info" /> <span>{gapWords(gap)}</span>
                      </p>
                    ))}
                    {data.hints.includes("add_free_time") && (
                      <p>
                        <Icon name="clock" />
                        <span>
                          <a href={links.profile}>Add your free time</a> to see when you could both
                          meet.
                        </span>
                      </p>
                    )}
                    {data.total > fits.length && (
                      <p>
                        <Icon name="people" />
                        <span>
                          Here are the first {fits.length} of {data.total} people. Choose a skill to
                          see others.
                        </span>
                      </p>
                    )}
                    <SharedLanguage hidden={data.hidden_by_language ?? 0} />
                    <LearnTogether space={space} wanted={wanted} skill={skill} />
                  </div>
                }
              />
            );
          }}
        </Show>
      </Frame>
      {!space.isPair && <OpenSeats space={space} skill={skill} />}
    </>
  );
}

export function AskActions({
  fit,
  waiting,
  readOnly,
}: {
  fit: Fit;
  waiting?: boolean;
  readOnly?: boolean;
}) {
  const links = useLinks();
  const { person, taught } = fit;
  const name = firstName(person.display_name);
  const kind = fit.kind === "together" ? "together" : "learn";
  return (
    <>
      {waiting ? (
        <LinkButton look="butter" icon="inbox" href={links.sessions({ show: "requests" })}>
          You asked {name}. See your request
        </LinkButton>
      ) : (
        !readOnly && (
          <LinkButton
            look="butter"
            icon="calendar"
            href={links.ask(person.id, { skill: taught.id, kind })}
          >
            Find a time with {name}
          </LinkButton>
        )
      )}
      <div className="discover-side">
        {!readOnly && givesOf(fit).length > 0 && fit.kind === "mentor" && (
          <LinkButton
            look="text"
            icon="swap"
            href={links.ask(person.id, { skill: taught.id, kind: "swap" })}
          >
            Propose a swap
          </LinkButton>
        )}
        <LinkButton look="text" icon="person" href={links.person(person.id)}>
          More about {name}
        </LinkButton>
      </div>
    </>
  );
}

/** The limit that I set myself. It always says how many people it hides. */
export function SharedLanguage({ hidden, only }: { hidden: number; only?: boolean }) {
  const profile = useData<LearnerProfile>("/me/learner-profile");
  const links = useLinks();
  const { error, run } = useAction();
  const mine = profile.data;
  if (!mine) return null;
  if (!mine.languages.length)
    return only ? null : (
      <p>
        <Icon name="languages" />
        <span>
          <a href={links.profile}>Add the languages you can learn in</a> to see which one you share.
        </span>
      </p>
    );
  const change = (on: boolean) =>
    run(async () => {
      const { institution, ...rest } = mine;
      await put("/me/learner-profile", {
        ...rest,
        institution_id: institution?.id ?? null,
        only_shared_language: on,
      });
      say(on ? "Showing only people who share a language with you." : "Showing everyone.");
    });
  return (
    <>
      <Switch
        label="Only people who share a language with me"
        hint={
          mine.only_shared_language
            ? hidden
              ? `${count(hidden, "person is", "people are")} hidden by this now.`
              : "Nobody is hidden by this now."
            : undefined
        }
        checked={mine.only_shared_language}
        onChange={(on) => void change(on)}
      />
      <Refused error={error} />
    </>
  );
}

/** Two people who learn the same thing meet only when both agreed to it. */
export function LearnTogether(props: {
  space: Place;
  wanted: MySkill[];
  skill?: string;
  big?: boolean;
}) {
  const { space, big } = props;
  const { busy, error, run } = useAction();
  const closed = props.wanted.filter(
    (one) => !one.study_together && (!props.skill || one.skill.id === props.skill),
  );
  if (!closed.length || space.isPair) return null;
  const names = skillNames(closed.map((one) => one.skill));
  const turnOn = async () => {
    const done = await run(async () => {
      for (const one of closed) await patch(`${space.api}/me/skills/${one.id}`, { study_together: true });
    });
    if (done) say(`You are open to learning ${names} together.`);
  };
  return (
    <>
      <div className="discover-together">
        {!big && <Icon name="together" />}
        <p>
          <b>Also learn with someone at your level?</b> People who are learning {names} can find
          you, and you find them.
        </p>
        <Button look={big ? "main" : "soft"} busy={busy} onClick={() => void turnOn()}>
          Learn {closed.length > 1 ? "them" : names} together
        </Button>
      </div>
      <Refused error={error} />
    </>
  );
}
