// One question for each step. What is answered is saved at once, and the coloured half shows it.
import { type ReactNode, useState } from "react";
import { go } from "../../app/routes";
import { useMe } from "../../app/session";
import { post } from "../../lib/api";
import { useData, useLists } from "../../lib/data";
import { count, firstName, languageName, listOf, nameIn } from "../../lib/names";
import { HERE, zoneName } from "../../lib/time";
import type { LearningPath } from "../../contracts";
import type { Space } from "../../types";
import {
  Button,
  Exchange,
  Form,
  Icon,
  type IconName,
  Notice,
  type Option,
  Refused,
  Segmented,
  Show,
  Skeleton,
  SkillTag,
  SubmitButton,
  TextField,
} from "../../ui";
import * as facts from "../profile/facts";
import { useAbout, useWeek } from "../profile/saving";
import { SkillEditor, SkillPicker, TeachLevel, useAdding, useMySkills, useSkillList } from "../profile/skills";
import { hoursOf, weekWords, WeekEditor } from "../profile/week";
import type { StepProps } from ".";
import {
  fitWords,
  type Here,
  isTogether,
  once,
  Scene,
  useLearners,
  useMembers,
  useReach,
} from "./scene";

const You = () => {
  const { user } = useMe();
  return { who: user, name: "You" };
};

// --- 1 ---------------------------------------------------------------------------------

export function Community({ here, to, frame }: StepProps) {
  const { user, guest } = useMe();
  const [way, setWay] = useState<"code" | "new">("code");
  const [name, setName] = useState("");
  const [more, setMore] = useState(false);
  const members = useMembers(here);
  const others = (members.data ?? []).filter((one) => one.id !== here?.my_membership_id);
  // Whoever has a drawing stands at the front: a crowd of initials says less.
  others.sort((a, b) => Number(Boolean(b.portrait)) - Number(Boolean(a.portrait)));
  const you = You();
  const typed = way === "new" && (!here || more) ? name.trim() : "";
  const joined = here && !typed;
  return frame({
    title: here ? "You have a community" : `Hello ${firstName(user.display_name)}. Who do you learn with?`,
    text: here ? (
      <p>
        You are in <b>{here.name}</b>. Only its members can see what is in it.
      </p>
    ) : (
      <p>A community is one class, club or group of friends. Only its members see each other.</p>
    ),
    answered: Boolean(here),
    skip: "Not now",
    children: guest ? (
      <p className="soft">A guest stays in this private copy. With an account you can join others.</p>
    ) : here && !more ? (
      <Button look="text" onClick={() => setMore(true)}>
        Join or start another one
      </Button>
    ) : (
      <div className="welcome-ways">
        <Segmented
          label="How to begin"
          value={way}
          onChange={setWay}
          wide
          options={[
            { value: "code", label: "I have a code" },
            { value: "new", label: "Start a new one" },
          ]}
        />
        {way === "code" ? (
          <Form
            key="code"
            label="Join"
            className="welcome-line"
            action={async (data) => {
              const space = await post<Space>("/invites/accept", { code: data.get("code") });
              go(to("learn", space.id));
            }}
          >
            <TextField
              name="code"
              label="Invite code"
              hint="Someone who organises the community can give you one."
              required
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
            />
            <SubmitButton>Join</SubmitButton>
          </Form>
        ) : (
          <Form
            key="new"
            label="Start a community"
            className="welcome-line"
            action={async (data) => {
              const space = await post<Space>("/spaces", {
                name: data.get("name"),
                time_zone: HERE,
              });
              go(to("learn", space.id));
            }}
          >
            <TextField
              name="name"
              label="Its name"
              hint={`You look after it, and can invite others. Its time zone will be ${zoneName(HERE)}.`}
              required
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
            <SubmitButton>Start it</SubmitButton>
          </Form>
        )}
      </div>
    ),
    scene: (
      <Scene
        tone="butter"
        people={
          joined && others.length
            ? [you, ...others.slice(0, 2).map((who) => ({ who }))]
            : [{ ...you, says: typed ? "Come and learn with me" : `I am ${firstName(user.display_name)}` }]
        }
      >
        {joined || typed ? (
          <p className="welcome-big">
            <span className="welcome-sign">{typed || here?.name}</span>
          </p>
        ) : (
          <p className="welcome-big">Your class, your club, or three friends</p>
        )}
        {joined && members.data && (
          <p>
            {others.length
              ? `${count(members.data.length, "person", "people")}, with you`
              : "You are the first one here. You can invite others from the community page."}
          </p>
        )}
      </Scene>
    ),
  });
}

/** Steps about skills and time have nowhere to be saved without a community. */
function needsCommunity({ to, frame }: StepProps, title: string) {
  return frame({
    title,
    answered: false,
    skip: "Go on without it",
    children: (
      <Notice
        tone="info"
        title="This belongs to a community"
        action={
          <Button look="soft" onClick={() => go(to("community"))}>
            Join or start one
          </Button>
        }
      >
        Join or start one first. You can also do that later, and add this in your profile.
      </Notice>
    ),
    scene: <Scene tone="butter" people={[You()]} />,
  });
}

// --- 2 ---------------------------------------------------------------------------------

/** Skills that many courses begin with. Only those on the list of this server are shown. */
const FIRST = ["Python", "Java", "Data structures", "SQL", "Git", "React", "Machine learning", "C"];

function LearnHere({ here, frame }: StepProps & { here: Here }) {
  const mine = useMySkills(here.api);
  const list = useSkillList(here.api);
  const paths = useData<{ items: LearningPath[] }>("/paths");
  const adding = useAdding(here.api, mine, true);
  const reach = useReach(here);
  const [lost, setLost] = useState(false);
  const [open, setOpen] = useState<string>();
  const [another, setAnother] = useState(false);
  const learns = mine.data?.items.filter((held) => held.direction === "learn") ?? [];
  const held = learns.find((one) => one.skill.id === open) ?? learns.at(-1);
  const pick = async (id: string) => {
    if (await adding.learn(id)) {
      setOpen(id);
      setAnother(false);
      setLost(false);
      // The button that was pressed is gone. The new question is read out.
      document.getElementById("welcome-title")?.focus({ preventScroll: true });
    }
  };
  const quick = FIRST.flatMap((name) => list.data?.find((one) => one.name === name) ?? []).filter(
    (one) => !learns.some((have) => have.skill.id === one.id),
  );
  const choosing = !held || another;
  const people = once(reach.items.filter((fit) => !held || fit.wanted.id === held.skill.id));
  return frame({
    title: choosing ? "What do you want to learn?" : `So you want to learn ${held.skill.name}`,
    text: choosing ? (
      <p>One is enough to begin. Members of {here.name} can see it.</p>
    ) : (
      <p>This is what you say about yourself. Nobody tests it.</p>
    ),
    answered: learns.length > 0,
    children: (
      <Show of={mine}>
        {() =>
          choosing ? (
            <div className="welcome-stack">
              <SkillPicker
                api={here.api}
                label="Skill"
                hideLabel
                taken={learns}
                onPick={(skill) => void pick(skill.value)}
              />
              {lost ? (
                <div className="welcome-paths">
                  <Show of={paths} small waiting={<Skeleton shape="row" times={2} />}>
                    {({ items }) => (
                      <>
                        <p>
                          {items.length ? (
                            <>
                              <b>These begin at zero.</b> Each has steps that two people can take
                              together.
                            </>
                          ) : (
                            "You need to know nothing before you begin with one of these."
                          )}
                        </p>
                        {items.map((path) => (
                          <button
                            key={path.path}
                            type="button"
                            disabled={learns.some((one) => one.skill.id === path.skill.id)}
                            onClick={() => void pick(path.skill.id)}
                          >
                            <b>{path.skill.name}</b>
                            <span>{path.steps.map((step) => step.title).join(", ")}</span>
                          </button>
                        ))}
                        {/* A server without paths still has the skills. */}
                        {!items.length &&
                          quick
                            .filter((one) => ["Python", "Git"].includes(one.name))
                            .map((one) => (
                              <button key={one.id} type="button" onClick={() => void pick(one.id)}>
                                <b>{one.name}</b>
                              </button>
                            ))}
                      </>
                    )}
                  </Show>
                </div>
              ) : (
                <div className="welcome-quick" role="group" aria-label="Or choose one of these">
                  {quick.slice(0, 7).map((one) => (
                    <button key={one.id} type="button" onClick={() => void pick(one.id)}>
                      {one.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="welcome-aside">
                <Button look="text" onClick={() => setLost(!lost)}>
                  {lost ? "Show single skills again" : "I don't know where to start"}
                </Button>
                {another && (
                  <Button look="text" onClick={() => setAnother(false)}>
                    Back to {held?.skill.name}
                  </Button>
                )}
              </div>
              <Refused error={adding.error} />
            </div>
          ) : (
            <div className="welcome-stack">
              <SkillEditor key={held.id} held={held} api={here.api} mine={mine} />
              <div className="welcome-aside">
                {learns
                  .filter((one) => one !== held)
                  .map((one) => (
                    <button
                      key={one.id}
                      type="button"
                      className="welcome-other"
                      onClick={() => setOpen(one.skill.id)}
                    >
                      <span className="unseen">Show </span>
                      {one.skill.name}
                    </button>
                  ))}
                <Button look="text" icon="plus" onClick={() => setAnother(true)}>
                  Add another skill
                </Button>
              </div>
            </div>
          )
        }
      </Show>
    ),
    scene: (
      <Scene
        tone="cobalt"
        people={[
          {
            ...You(),
            says: held ? `I want to learn ${held.skill.name}` : "I want to learn…",
          },
          ...people.slice(0, 1).map((fit) => ({ who: fit.person, says: fitWords(fit) })),
        ]}
      >
        {held && reach.ready && <LearnWords skill={held.skill.name} fits={people} />}
        {!held && <p className="welcome-big">Pick one thing. Someone may know it already.</p>}
      </Scene>
    ),
  });
}
function LearnWords(props: { skill: string; fits: ReturnType<typeof useReach>["items"] }) {
  const { skill, fits } = props;
  const teach = fits.filter((fit) => !isTogether(fit)).length;
  const together = fits.length - teach;
  if (!fits.length)
    return (
      <>
        <p className="welcome-big">Nobody here can help with {skill} yet</p>
        <p>Those who organise it can see that {skill} is wanted, but not by whom.</p>
      </>
    );
  return (
    <>
      <p className="welcome-big">
        {teach
          ? `${count(teach, "person", "people")} here could help you`
          : `${count(together, "person", "people")} here ${together === 1 ? "is" : "are"} learning it too`}
      </p>
      {teach > 0 && together > 0 && (
        <p>
          {count(together, "other")} would like to learn it together with someone.
        </p>
      )}
    </>
  );
}
export const Learn = (props: StepProps) =>
  props.here ? (
    <LearnHere {...props} here={props.here} />
  ) : (
    needsCommunity(props, "What do you want to learn?")
  );

// --- 3 ---------------------------------------------------------------------------------

function TimeHere({ here, frame }: StepProps & { here: Here }) {
  const week = useWeek(here.api);
  const reach = useReach(here);
  const slots = week.shown?.slots ?? [];
  const words = weekWords(slots);
  const free = once(
    reach.items.filter((fit) => fit.reasons.some((one) => one.code === "shared_time")),
  );
  return frame({
    title: "When are you usually free?",
    text: (
      <p className="welcome-private">
        <Icon name="lock" size={18} /> Private. Someone who fits you sees up to three times that you
        share.
      </p>
    ),
    answered: slots.length > 0,
    children: (
      <Show of={week.week} waiting={<Skeleton shape="panel" times={1} />}>
        {() => <WeekEditor of={week} />}
      </Show>
    ),
    scene: (
      <Scene
        tone="butter"
        people={[
          You(),
          ...free.slice(0, 1).map((fit) => ({ who: fit.person, says: "Is free then too" })),
        ]}
      >
        {slots.length ? (
          <>
            <ul className="welcome-times">
              {words.slice(0, 2).map((one) => (
                <li key={one.time}>
                  <b>{one.days}</b> {one.time}
                </li>
              ))}
            </ul>
            <p>
              {words.length > 2 && `And ${count(words.length - 2, "more time")}. `}
              {hoursOf(slots)} a week.
              {free.length > 0 &&
                ` ${count(free.length, "person who fits you is", "people who fit you are")} free then too.`}
            </p>
          </>
        ) : (
          <p className="welcome-big">One evening a week is enough</p>
        )}
      </Scene>
    ),
  });
}
export const Time = (props: StepProps) =>
  props.here ? (
    <TimeHere {...props} here={props.here} />
  ) : (
    needsCommunity(props, "When are you usually free?")
  );

// --- 4 ---------------------------------------------------------------------------------

export function Languages({ frame }: StepProps) {
  const of = useAbout();
  const spoken = of.shown?.languages ?? [];
  return frame({
    title: "Which languages can you learn in?",
    text: <p>Peerloom only uses what you enter here. It never guesses from your name or place.</p>,
    answered: spoken.length > 0,
    children: (
      <Show of={of.about}>{() => <facts.Languages of={of} plain={spoken.length === 0} />}</Show>
    ),
    scene: (
      <Scene tone="sky" people={[You()]}>
        {spoken.length ? (
          <ul className="welcome-languages">
            {spoken.map((one) => (
              <li key={one.code} className={`is-${one.comfort}`}>
                <b lang={one.code} dir="auto">
                  {facts.ownName(one.code)}
                </b>
                {facts.ownName(one.code) !== languageName(one.code) && (
                  <small>{languageName(one.code)}</small>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="welcome-big">It is easier in a language that you both speak</p>
        )}
      </Scene>
    ),
  });
}

// --- 5 ---------------------------------------------------------------------------------

const STYLE_ICONS: Record<string, IconName> = {
  videos: "video",
  reading: "learn",
  exercises: "exercises",
  projects: "spaces",
  discussion: "message",
};
const STYLE_WORDS: Record<string, string> = {
  videos: "watch",
  reading: "read",
  exercises: "practise",
  projects: "build things",
  discussion: "talk it through",
};

export function How({ here, frame }: StepProps) {
  const { user } = useMe();
  const of = useAbout();
  const partner = facts.usePartner(here?.api ?? null);
  const lists = useLists().data;
  const styles = of.shown?.study_styles ?? [];
  const kind = partner.shown?.preferred_relationship;
  const meet = of.shown?.meeting_preference;
  const said = styles.length > 0 || Boolean(kind) || Boolean(meet);
  const someone = { display_name: "?" };
  return frame({
    title: "How do you like to learn?",
    answered: said,
    children: (
      <Show of={of.about}>
        {() => (
          <div className="welcome-stack is-wide">
            <facts.Styles of={of} />
            {here && <facts.Partner api={here.api} />}
          </div>
        )}
      </Show>
    ),
    scene: (
      <Scene tone="mint" people={kind ? [] : [You()]}>
        <p className="welcome-big">
          {styles.length
            ? `I like to ${listOf(styles.map((code) => STYLE_WORDS[code] ?? nameIn(lists?.study_styles, code)))}`
            : "Everyone learns in their own way"}
          {styles.length > 0 && meet && (meet === "online" ? ", online" : ", in person")}
        </p>
        {styles.length > 0 && (
          <p className="welcome-icons" aria-hidden="true">
            {styles.map((code) => (
              <span key={code}>
                <Icon name={STYLE_ICONS[code] ?? "star"} size={30} />
              </span>
            ))}
          </p>
        )}
        {kind && (
          <div className="welcome-kind">
            <Exchange
              big
              me={user}
              myName="You"
              other={someone}
              learns={kind === "together" ? undefined : "Teaches you"}
              gives={kind === "exchange" ? "You teach" : undefined}
              together={kind === "together" ? "Both learn" : undefined}
            />
          </div>
        )}
      </Scene>
    ),
  });
}

// --- 6 ---------------------------------------------------------------------------------

export function Studies({ frame }: StepProps) {
  const { user } = useMe();
  const of = useAbout();
  const { studies, place } = facts.useFacts(of.shown);
  const college = of.shown?.institution?.name;
  const said = Boolean(studies || place || college);
  return frame({
    title: "What do you study, and where?",
    text: (
      <p>
        {of.shown?.show_in_communities === false
          ? "Hidden from everyone, as you chose. All of it is optional."
          : "All of it is optional. Members of your communities can see it, and you can hide it at the end."}
      </p>
    ),
    answered: said,
    children: <Show of={of.about}>{() => <facts.Studies of={of} />}</Show>,
    scene: (
      <Scene tone="soft" people={[You()]}>
        <p className="welcome-big">{user.display_name}</p>
        {said ? (
          <ul className="welcome-facts">
            {studies && (
              <li>
                <Icon name="teach" /> {studies[0]?.toUpperCase()}
                {studies.slice(1)}
              </li>
            )}
            {college && (
              <li>
                <Icon name="school" /> {college}
              </li>
            )}
            {place && (
              <li>
                <Icon name="place" /> {place}
              </li>
            )}
          </ul>
        ) : (
          <p>It can help to find someone from your own course or city.</p>
        )}
      </Scene>
    ),
  });
}

// --- 7 ---------------------------------------------------------------------------------

function TeachHere({ here, frame }: StepProps & { here: Here }) {
  const mine = useMySkills(here.api);
  const adding = useAdding(here.api, mine, true);
  const learners = useLearners(here);
  const [asked, setAsked] = useState<Option>();
  const teaches = mine.data?.items.filter((held) => held.direction === "teach") ?? [];
  const names = teaches.map((held) => held.skill.name);
  return frame({
    title: "Is there something you could teach?",
    text: <p>Basics are enough to help someone who is new. Members of {here.name} can see it.</p>,
    answered: teaches.length > 0,
    skip: "Nothing yet, and that is fine",
    children: (
      <Show of={mine}>
        {() => (
          <div className="welcome-stack">
            {asked ? (
              <TeachLevel
                skill={asked}
                busy={adding.busy}
                onCancel={() => setAsked(undefined)}
                onPick={async (level) => {
                  if (await adding.teach(asked.value, level)) setAsked(undefined);
                }}
              />
            ) : (
              <SkillPicker
                api={here.api}
                label={teaches.length ? "Another skill" : "Skill to teach"}
                taken={teaches}
                onPick={setAsked}
              />
            )}
            {teaches.length > 0 && (
              <ul className="welcome-taught" aria-label="You can teach">
                {teaches.map((held) => (
                  <li key={held.id}>
                    <SkillTag way="teach">{held.skill.name}</SkillTag>
                  </li>
                ))}
              </ul>
            )}
            <Refused error={adding.error} />
          </div>
        )}
      </Show>
    ),
    scene: (
      <Scene
        tone="ink"
        people={[
          { ...You(), says: names.length ? `I can teach ${names.at(-1)}` : undefined },
          ...(names.length ? learners.people.slice(0, 1).map((who) => ({ who })) : []),
        ]}
      >
        {names.length ? (
          <>
            <p className="welcome-big">
              {learners.total
                ? `You could help ${count(learners.total, "person", "people")} here`
                : "Nobody here has asked for it yet"}
            </p>
            <p>You decide each time whether you say yes.</p>
          </>
        ) : (
          <p className="welcome-big">Nothing yet, and that is fine</p>
        )}
      </Scene>
    ),
  });
}
export const Teach = (props: StepProps) =>
  props.here ? (
    <TeachHere {...props} here={props.here} />
  ) : (
    needsCommunity(props, "Is there something you could teach?")
  );

// --- 8 ---------------------------------------------------------------------------------

export function Portrait({ frame }: StepProps) {
  const { user } = useMe();
  const of = useAbout();
  const all = facts.useFacts(of.shown);
  const portrait = of.shown?.portrait ?? null;
  const seen = [all.studies, of.shown?.institution?.name, all.place, all.languages].filter(Boolean);
  const shows = of.shown?.show_in_communities;
  const line: ReactNode = shows
    ? seen.length
      ? seen.join(". ")
      : "You have not said anything about yourself yet."
    : "Only your name, portrait and skills.";
  return frame({
    title: "How should others see you?",
    answered: true,
    children: (
      <Show of={of.about}>
        {() => (
          <div className="welcome-stack is-wide">
            <facts.PortraitChoice of={of} />
            <facts.Visibility of={of} />
          </div>
        )}
      </Show>
    ),
    scene: (
      <Scene
        tone="own"
        people={[
          {
            who: { display_name: user.display_name, portrait },
            name: portrait ? facts.drawingName(portrait) : "Your initials",
          },
        ]}
      >
        <p className="welcome-big">{user.display_name}</p>
        <p>{line}</p>
      </Scene>
    ),
  });
}
