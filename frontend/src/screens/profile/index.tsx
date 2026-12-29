// My profile: one picture of me, and three parts. Everything is changed where it stands, and
// each part says who can see it.
import { type ReactNode, useState } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import { useAction } from "../../lib/action";
import { patch, post, remove } from "../../lib/api";
import { useAll, useData, useLists } from "../../lib/data";
import { count, nameIn } from "../../lib/names";
import { dayName, zoneName } from "../../lib/time";
import type { Goal, Member, Ref } from "../../types";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  Form,
  Icon,
  IconButton,
  LinkButton,
  Notice,
  type Option,
  Portrait,
  Refused,
  say,
  Show,
  Skeleton,
  SubmitButton,
  Tabs,
  TextField,
} from "../../ui";
import * as facts from "./facts";
import { AsOthers } from "./others";
import { type About, useAbout, useWeek } from "./saving";
import { SkillPicker, SkillRow, TeachLevel, useAdding, useMySkills } from "./skills";
import { hoursOf, WeekEditor } from "./week";
import "./profile.css";

type Part = "skills" | "time" | "about";

/** Who can see a part: an eye for others, a lock for nobody else. */
const Seen = ({ by, children }: { by: "others" | "me"; children: ReactNode }) => (
  <p className="profile-seen">
    <Icon name={by === "me" ? "lock" : "eye"} size={18} />
    <span>{children}</span>
  </p>
);

export default function Profile() {
  const space = useSpace();
  const { user } = useMe();
  const links = useLinks();
  const { query } = useRoute();
  const of = useAbout();
  const all = facts.useFacts(of.shown);
  const [preview, setPreview] = useState(false);
  const part = (["time", "about"].find((one) => one === query.get("part")) ?? "skills") as Part;
  const portrait = of.shown ? of.shown.portrait : user.portrait;
  const seers = space.isPair ? (space.partner?.display_name ?? "Your partner") : space.name.replace(/^Sample: /, "");
  const by = space.isPair ? seers : `Members of ${seers}`;
  const lines = [all.studies, of.shown?.institution?.name, all.place].filter(Boolean);
  return (
    <div className="profile">
      <header className="profile-me">
        <Portrait
          of={{ display_name: user.display_name, portrait }}
          size="fill"
          className="profile-face"
        />
        <div>
          <h1>{user.display_name}</h1>
          {lines.length > 0 && (
            <ul>
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="profile-me-acts">
            <Button look="ink" icon="eye" onClick={() => setPreview(true)}>
              As others see you
            </Button>
            <a href={links.settings()}>Change your name</a>
          </div>
        </div>
      </header>
      <div className="profile-main">
        {space.ended && (
          <Notice title="This has ended">
            Your skills, goals and time here can be read, and not changed.
          </Notice>
        )}
        <Tabs<Part>
          label="Parts of your profile"
          value={part}
          onChange={(next) => setQuery({ part: next === "skills" ? null : next })}
          tabs={[
            {
              value: "skills",
              label: "Skills and goals",
              content: <SkillsAndGoals by={by} />,
            },
            { value: "time", label: "Free time", content: <Time /> },
            { value: "about", label: "About you", content: <AboutYou of={of} /> },
          ]}
        />
      </div>
      <Dialog
        open={preview}
        onClose={() => setPreview(false)}
        title={space.isPair ? `What ${seers} sees` : "As others see you"}
        size="l"
      >
        <AsOthers />
      </Dialog>
    </div>
  );
}

// --- Skills and goals --------------------------------------------------------------------

function SkillsAndGoals({ by }: { by: string }) {
  const space = useSpace();
  const mine = useMySkills(space.api);
  return (
    <>
      <Seen by="others">
        {by} can see your skills and levels. The levels are what you say about yourself.
      </Seen>
      <Show of={mine} waiting={<Skeleton shape="panel" times={2} />}>
        {() => (
          <div className="profile-sides">
            <Side way="learn" mine={mine} />
            <Side way="teach" mine={mine} />
          </div>
        )}
      </Show>
      <Goals />
    </>
  );
}

function Side({ way, mine }: { way: "learn" | "teach"; mine: ReturnType<typeof useMySkills> }) {
  const space = useSpace();
  const adding = useAdding(space.api, mine);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<Option>();
  const [fresh, setFresh] = useState<string>();
  const some = mine.data?.items.filter((held) => held.direction === way) ?? [];
  const teach = way === "teach";
  const title = teach ? "You can teach" : "You want to learn";
  return (
    <section className={`profile-side is-${way}`} aria-label={title}>
      <h2>
        <Icon name={way} size={24} /> {title}
      </h2>
      {some.length === 0 && (
        <p className="soft">
          {teach
            ? "Nothing yet, and that is fine. Basics are enough to help someone who is new."
            : "Add one skill, and Peerloom looks for people who fit."}
        </p>
      )}
      {some.length > 0 && (
        <ul>
          {some.map((held) => (
            <SkillRow
              key={held.id}
              held={held}
              api={space.api}
              mine={mine}
              fixed={space.ended}
              open={held.skill.id === fresh}
            />
          ))}
        </ul>
      )}
      {!space.ended &&
        (asked ? (
          <TeachLevel
            skill={asked}
            busy={adding.busy}
            onCancel={() => setAsked(undefined)}
            onPick={async (level) => {
              if (await adding.teach(asked.value, level)) {
                setAsked(undefined);
                setOpen(false);
              }
            }}
          />
        ) : open || some.length === 0 ? (
          <SkillPicker
            api={space.api}
            label={teach ? "Skill to teach" : "Skill to learn"}
            taken={some}
            onPick={(skill) => {
              if (teach) setAsked(skill);
              else {
                setFresh(skill.value);
                void adding.learn(skill.value).then((fine) => fine && setOpen(false));
              }
            }}
          />
        ) : (
          <Button look="soft" icon="plus" onClick={() => setOpen(true)}>
            {teach ? "Add a skill to teach" : "Add a skill to learn"}
          </Button>
        ))}
      <Refused error={adding.error} />
      {some.length > 0 && !space.isPair && <Reach way={way} />}
      {teach && some.length > 0 && <Limit />}
    </section>
  );
}

/** Who a side reaches now. It is read again after each change. */
function Reach({ way }: { way: "learn" | "teach" }) {
  const { api } = useSpace();
  const links = useLinks();
  const teachers = useData<{ items: { person: Ref }[]; total: number }>(
    way === "learn" ? `${api}/suggestions?limit=4` : null,
  ).data;
  const learners = useData<{ people: Ref[]; people_total: number }>(
    way === "teach" ? `${api}/graph?lens=help_others&limit=4` : null,
  ).data;
  const people = teachers?.items.map((one) => one.person) ?? learners?.people;
  const total = teachers?.total ?? learners?.people_total ?? 0;
  if (!people) return null;
  if (!total)
    return (
      <p className="profile-reach">
        {way === "learn" ? "Nobody here can teach you these yet." : "Nobody here needs these yet."}
      </p>
    );
  return (
    <div className="profile-reach">
      <ul>
        {people.slice(0, 4).map((one) => (
          <li key={one.id}>
            <a href={links.person(one.id)} aria-label={one.display_name}>
              <Portrait of={one} size="s" />
            </a>
          </li>
        ))}
      </ul>
      <a href={links.discover()}>
        {count(total, "person", "people")} {way === "learn" ? "could teach you" : "you could help"}
      </a>
    </div>
  );
}

function Limit() {
  const { api, ended } = useSpace();
  const { shown, change, error } = facts.usePartner(api);
  if (!shown) return null;
  const limit = shown.weekly_limit;
  const set = (weekly_limit: number) => void change({ weekly_limit });
  return (
    <div className="profile-limit" role="group" aria-label="Weekly limit">
      <p>
        <b>At most {count(limit, "session")} a week</b>
        <small>How many you teach. Only you see this number.</small>
      </p>
      {!ended && (
        <div>
          <IconButton
            icon="minus"
            look="well"
            label="One less"
            disabled={limit <= 1}
            onClick={() => set(limit - 1)}
          />
          <output aria-live="polite">{limit}</output>
          <IconButton
            icon="plus"
            look="well"
            label="One more"
            disabled={limit >= 20}
            onClick={() => set(limit + 1)}
          />
        </div>
      )}
      <Refused error={error} />
    </div>
  );
}

const STATES = { active: null, achieved: "Achieved", dropped: "Dropped" } as const;
const dateWords = (date: string) => {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return dayName({ year, month, date: day }, { day: "numeric", month: "long", year: "numeric" });
};

function Goals() {
  const space = useSpace();
  const goals = useData<{ items: Goal[] }>(`${space.api}/me/goals`);
  const [editing, setEditing] = useState<Goal | "new">();
  return (
    <section className="profile-goals" aria-label="Goals">
      <header>
        <div>
          <h2>Your goals</h2>
          <Seen by="me">Only you can read these. They help to explain who fits you.</Seen>
        </div>
        {!space.ended && Boolean(goals.data?.items.length) && (
          <Button look="soft" icon="plus" onClick={() => setEditing("new")}>
            Add a goal
          </Button>
        )}
      </header>
      <Show of={goals} small>
        {({ items }) =>
          items.length ? (
            <ul>
              {[...items]
                .sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active"))
                .map((goal) => (
                  <GoalRow key={goal.id} goal={goal} edit={() => setEditing(goal)} />
                ))}
            </ul>
          ) : (
            <div className="profile-goals-none">
              <p>What would you like to be able to do?</p>
              {!space.ended && (
                <Button look="soft" icon="plus" onClick={() => setEditing("new")}>
                  Add a goal
                </Button>
              )}
            </div>
          )
        }
      </Show>
      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(undefined)}
        title={editing === "new" ? "Add a goal" : "Change this goal"}
        size="s"
      >
        {editing && (
          <GoalForm
            goal={editing === "new" ? undefined : editing}
            close={() => setEditing(undefined)}
          />
        )}
      </Dialog>
    </section>
  );
}

function GoalRow({ goal, edit }: { goal: Goal; edit: () => void }) {
  const { api, ended } = useSpace();
  const { busy, error, run } = useAction();
  const path = `${api}/me/goals/${goal.id}`;
  const state = STATES[goal.status];
  const set = (status: Goal["status"], words: string) =>
    void run(() => patch(path, { status })).then((fine) => fine && say(words));
  return (
    <li className={state ? "is-over" : undefined}>
      <div>
        <h3>{goal.text}</h3>
        <p>
          {goal.skill.name}
          {goal.target_date && `, by ${dateWords(goal.target_date)}`}{" "}
          {state && <Badge tone={goal.status === "achieved" ? "mint" : "plain"}>{state}</Badge>}
        </p>
        <Refused error={error} />
      </div>
      {!ended && (
        <div>
          {goal.status === "active" ? (
            <Button
              look="soft"
              size="s"
              icon="check"
              busy={busy}
              onClick={() => set("achieved", "Goal marked as achieved.")}
            >
              Mark as achieved
            </Button>
          ) : (
            <Button look="soft" size="s" busy={busy} onClick={() => set("active", "Goal reopened.")}>
              Reopen
            </Button>
          )}
          <IconButton icon="edit" label={`Change ${goal.text}`} onClick={edit} />
          <ConfirmDialog
            open={(start) => (
              <IconButton icon="trash" label={`Delete ${goal.text}`} onClick={start} />
            )}
            title="Delete this goal?"
            body={() => <p>“{goal.text}” will be deleted.</p>}
            confirm="Delete goal"
            act={async () => {
              await remove(path);
              say("Goal deleted.");
            }}
          />
        </div>
      )}
    </li>
  );
}

function GoalForm({ goal, close }: { goal?: Goal; close: () => void }) {
  const { api } = useSpace();
  const mine = useMySkills(api);
  const only = mine.data?.items.filter((held) => held.direction === "learn");
  // With one skill to learn, there is only one likely answer. It can be changed.
  const first = only?.length === 1 ? only[0]?.skill : undefined;
  const start = goal?.skill ?? first;
  const [skill, setSkill] = useState<Option | null>(
    start ? { value: start.id, label: start.name } : null,
  );
  const { busy, error, run } = useAction();
  return (
    <Form
      keep
      action={async (data) => {
        const body = {
          text: data.get("text"),
          skill_id: skill?.value,
          target_date: data.get("target_date") || null,
        };
        if (goal) await patch(`${api}/me/goals/${goal.id}`, body);
        else await post(`${api}/me/goals`, body);
        say(goal ? "Goal changed." : "Goal added.");
        close();
      }}
    >
      <TextField
        name="text"
        label="What do you want to be able to do?"
        required
        maxLength={280}
        defaultValue={goal?.text}
      />
      <div className="profile-goal-skill">
        <SkillPicker api={api} label="Skill for this goal" value={skill} onPick={setSkill} />
      </div>
      <TextField
        name="target_date"
        label="By"
        optional
        type="date"
        defaultValue={goal?.target_date ?? ""}
      />
      <div className="profile-goal-acts">
        {skill ? (
          <SubmitButton>{goal ? "Save goal" : "Add goal"}</SubmitButton>
        ) : (
          <Button disabled>Choose a skill first</Button>
        )}
        {goal?.status === "active" && (
          <Button
            look="text"
            busy={busy}
            onClick={() =>
              void run(() => patch(`${api}/me/goals/${goal.id}`, { status: "dropped" })).then(
                (fine) => {
                  if (!fine) return;
                  say("Goal dropped.");
                  close();
                },
              )
            }
          >
            Drop this goal
          </Button>
        )}
      </div>
      <Refused error={error} />
    </Form>
  );
}

// --- Free time ---------------------------------------------------------------------------

function Time() {
  const space = useSpace();
  const week = useWeek(space.api);
  const slots = week.shown?.slots ?? [];
  return (
    <>
      <div className="profile-time-head">
        <h2>{slots.length ? `${hoursOf(slots)} a week` : "When are you usually free?"}</h2>
        <Seen by="me">
          Only you see your week. Someone who fits you sees up to three times that you share.
        </Seen>
      </div>
      <Show of={week.week} waiting={<Skeleton shape="panel" times={1} />}>
        {() => <WeekEditor of={week} fixed={space.ended} />}
      </Show>
      <details className="profile-more">
        <summary>How private is this?</summary>
        <p>
          By changing their own week again and again, a person who fits you could work out most of
          yours. If you do not want that, leave your week empty. You are still suggested, without
          times.
        </p>
      </details>
    </>
  );
}

// --- About you ---------------------------------------------------------------------------

function Fact(props: { title: string; value: ReactNode; none: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={open ? "profile-fact is-open" : "profile-fact"} aria-label={props.title}>
      <div>
        <h3>{props.title}</h3>
        {!open && (props.value ? <p>{props.value}</p> : <p className="soft">{props.none}</p>)}
        <Button
          look="text"
          aria-expanded={open}
          aria-label={`${open ? "Close" : props.value ? "Change" : "Add"} ${props.title.toLowerCase()}`}
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : props.value ? "Change" : "Add"}
        </Button>
      </div>
      {open && props.children}
    </section>
  );
}

function AboutYou({ of }: { of: About }) {
  const space = useSpace();
  const { user } = useMe();
  const links = useLinks();
  const lists = useLists().data;
  const all = facts.useFacts(of.shown);
  const partner = facts.usePartner(space.isPair ? null : space.api);
  const members = useAll<Member>(space.isPair ? null : `${space.api}/members`);
  const about = of.shown;
  const shows = about?.show_in_communities;
  const kind = partner.shown?.preferred_relationship;
  const words = (...parts: (string | false | null | undefined)[]) =>
    parts.filter(Boolean).join(". ");
  return (
    <Show of={of.about} waiting={<Skeleton shape="row" times={5} />}>
      {() => (
        <>
          <div className="profile-visible">
            <facts.Visibility of={of} />
          </div>
          <div className="profile-facts">
            <Fact
              title="Portrait"
              value={about?.portrait ? facts.drawingName(about.portrait) : "Your initials"}
              none=""
            >
              <facts.PortraitChoice of={of} />
            </Fact>
            <Fact
              title="Studies and place"
              value={words(all.studies, about?.institution?.name, all.place)}
              none="Nothing yet. It can help to find people from your course or city."
            >
              <facts.Studies of={of} />
            </Fact>
            <Fact
              title="Languages"
              value={words(
                all.languages,
                about?.resource_language &&
                  `Videos and articles in ${nameIn(lists?.languages, about.resource_language)}`,
                about?.only_shared_language && "Only people who share a language with you",
              )}
              none="Nothing yet. Peerloom never guesses them."
            >
              <facts.Languages of={of} />
            </Fact>
            <Fact title="Interests" value={all.interests} none="Nothing yet.">
              <facts.Interests of={of} />
            </Fact>
            <Fact
              title="How you learn"
              value={words(
                all.styles,
                about?.meeting_preference &&
                  (about.meeting_preference === "online" ? "Online" : "In person"),
                kind && facts.partnerName(kind),
              )}
              none="Nothing yet."
            >
              <div className="profile-fields">
                <facts.Styles of={of} />
                {!space.isPair && <facts.Partner api={space.api} />}
              </div>
            </Fact>
          </div>
          <Seen by={shows ? "others" : "me"}>
            {shows
              ? "What helps you learn, the language of videos and who you prefer are never shown to others."
              : "Hidden. Others see only your name, portrait and skills."}{" "}
            Your time zone is {zoneName(user.time_zone)}.
          </Seen>
          {members.data?.length === 1 && (
            <Notice
              title="Nobody else is here yet"
              action={
                space.isOrganiser && (
                  <LinkButton look="soft" href={links.community("invites")}>
                    Invite members
                  </LinkButton>
                )
              }
            >
              Others see this once they join.
            </Notice>
          )}
        </>
      )}
    </Show>
  );
}
