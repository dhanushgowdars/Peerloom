import "../src/styles/base.css";
import { type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Refusal } from "../src/lib/api";
import type { Loaded } from "../src/lib/data";
import { addDays, type Day, read, sameDay, weekdayOf } from "../src/lib/time";
import type { Reason } from "../src/types";
import {
  Badge,
  type Block,
  Button,
  Buttons,
  Checkbox,
  Combobox,
  ConfirmDialog,
  Crowd,
  DataTable,
  DayBlock,
  Dialog,
  EmptyState,
  ErrorState,
  Exchange,
  FilterChip,
  Form,
  Icon,
  IconButton,
  LevelMeter,
  LevelPath,
  LinkButton,
  Logo,
  Menu,
  MonthCalendar,
  MultiCombobox,
  NotKnown,
  Notice,
  type Option,
  Panel,
  PasswordField,
  PersonChip,
  Place,
  Popover,
  Portrait,
  RadioCards,
  type ReasonCode,
  Reasons,
  RELATIONSHIPS,
  Row,
  Rows,
  say,
  Segmented,
  Select,
  Sheet,
  Show,
  Skeleton,
  SkillTag,
  Stepper,
  StreakDots,
  SubmitButton,
  Switch,
  Tabs,
  TextArea,
  TextField,
  TimeRange,
  Toasts,
  Tooltip,
  WeekGrid,
  When,
} from "../src/ui";
import "./kit.css";

const ZONE = "Asia/Kolkata";
const person = (display_name: string, n?: number) => ({
  display_name,
  portrait: n ? `peeps-${String(n).padStart(2, "0")}` : null,
});
const ASHA = person("Asha", 1);
const BEN = person("Ben", 2);
const CHEN = person("Chen", 3);
const RAVI = person("Ravi Venkataraghavan", 6);
const TARA = person("Tara Iyer");
const ODA = person("Oda");
const LONG = person("Maria Fernanda Vasconcelos-Montgomery de Albuquerque");

/** A moment some days from today, in India. */
const at = (days: number, hour: number, minute = 0) => {
  const day = addDays(read(new Date(), ZONE), days);
  const text = [day.year, day.month, day.date].map((n) => String(n).padStart(2, "0")).join("-");
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return `${text}T${time}:00+05:30`;
};

const LANGUAGES = new Intl.DisplayNames(["en"], { type: "language" });
const COUNTRIES = new Intl.DisplayNames(["en"], { type: "region" });
const letters = [..."abcdefghijklmnopqrstuvwxyz"];
const named = (codes: string[], names: Intl.DisplayNames): Option[] =>
  codes
    .map((value) => ({ value, label: names.of(value) ?? value }))
    .filter((one) => one.label !== one.value && !one.label.startsWith("Unknown"))
    .sort((a, b) => a.label.localeCompare(b.label));
const pairs = letters.flatMap((a) => letters.map((b) => a + b));
const languages = named(pairs, LANGUAGES);
const countries = named(
  pairs.map((one) => one.toUpperCase()),
  COUNTRIES,
);
const skills: Option[] = [
  ["Programming", ["Python", "JavaScript", "Java", "C", "Rust"]],
  ["Data", ["SQL", "Statistics", "Machine learning", "Linear algebra"]],
  ["Design", ["Figma", "Accessibility"]],
].flatMap(([group, names]) =>
  (names as string[]).map((label) => ({ value: label, label, group: group as string })),
);
const COLLEGES: Option[] = [
  { value: "1", label: "Riverside Institute of Technology", hint: "Bengaluru, India" },
  { value: "2", label: "Lakeside College of Engineering", hint: "Mysuru, India" },
  { value: "3", label: "Harbour University", hint: "Toronto, Canada" },
];

const reason = (code: ReasonCode, more: Partial<Reason> = {}): Reason => ({
  code,
  skills: [],
  levels: null,
  goals: [],
  times: [],
  languages: [],
  interests: [],
  ...more,
});
const skill = (name: string) => ({ id: name, name });
const HELPS = [
  reason("teaches_skill", { skills: [skill("Figma")] }),
  reason("related_skill", { skills: [skill("Sketch"), skill("Figma")] }),
  reason("level_above", { levels: 2 }),
  reason("serves_goal", { goals: ["Design my own portfolio site"] }),
  reason("can_swap", { skills: [skill("SQL")] }),
  reason("shared_time", {
    times: [
      { weekday: 1, start: "18:30", end: "21:00", minutes: 150 },
      { weekday: 3, start: "18:00", end: "20:00", minutes: 120 },
    ],
  }),
  reason("shared_language", { languages: ["kn", "en"] }),
  reason("same_institution"),
];
const LEARNS = [
  reason("both_learning", { skills: [skill("Python")] }),
  reason("same_level", { levels: 0 }),
  reason("near_level", { levels: 1 }),
  reason("same_target", { levels: 2 }),
  reason("shared_interest", { interests: ["open_source"] }),
  reason("same_department"),
];
const LIMITS = [
  reason("no_shared_time"),
  reason("partly_shared_language", { languages: ["hi"] }),
  reason("no_shared_language"),
  reason("language_not_listed"),
];

const PARTS: [string, () => ReactNode][] = [
  ["Colour and type", Basics],
  ["Buttons", ButtonsPart],
  ["Fields", Fields],
  ["Long lists", Lists],
  ["Choices", Choices],
  ["Dialogs and menus", Overlays],
  ["People", People],
  ["Skills and levels", Skills],
  ["Reasons", ReasonsPart],
  ["Times", Times],
  ["Month and week", Calendars],
  ["Comparison table", Comparison],
  ["Panels and rows", Panels],
  ["States", States],
];
const idOf = (name: string) => name.toLowerCase().replaceAll(" ", "-");

function Kit() {
  return (
    <div className="kit">
      <nav aria-label="Parts">
        <Logo />
        <ul>
          {PARTS.map(([name]) => (
            <li key={name}>
              <a href={`#${idOf(name)}`}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        <h1>What Peerloom is made of</h1>
        {PARTS.map(([name, Part]) => (
          <section key={name} id={idOf(name)}>
            <h2>{name}</h2>
            <Part />
          </section>
        ))}
      </main>
      <Toasts />
    </div>
  );
}

const Case = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="case">
    <p>{name}</p>
    <div>{children}</div>
  </div>
);

function Basics() {
  const grounds = [
    ["cobalt", "What you can do, and what comes to you"],
    ["ink", "What you give, and where you are"],
    ["butter", "Time that you share, and now"],
    ["blossom", "Someone waits for you"],
    ["mint", "Done, or learned together"],
    ["sky", "A ground for people"],
    ["well", "A quiet part"],
  ];
  return (
    <>
      <ul className="colours">
        {grounds.map(([name, says]) => (
          <li key={name} className={`colour-${name}`}>
            <b>{name}</b>
            {says}
          </li>
        ))}
      </ul>
      <Case name="Headings">
        <p className="type-show">Learn Figma with Ravi</p>
        <p className="type-h1">Good morning, Asha</p>
        <p className="type-h2">People who fit you</p>
        <p className="type-h3">Mina would like you to teach SQL</p>
      </Case>
      <Case name="Text">
        <p>
          Auto layout, and how to build a small component. <a href="#colour-and-type">A link</a>{" "}
          stands in the text.
        </p>
        <p>
          <small className="soft">A second line, 14.5 pixels, for what supports the first.</small>
        </p>
      </Case>
    </>
  );
}

function ButtonsPart() {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Case name="Looks">
        <Buttons>
          <Button icon="calendar">Find a time with Ben</Button>
          <Button look="soft">Decline</Button>
          <Button look="ink">Back to home</Button>
          <Button look="butter">Find people</Button>
          <Button look="danger">Leave the community</Button>
          <Button look="text">Skip this step</Button>
        </Buttons>
      </Case>
      <Case name="Small">
        <Buttons>
          <Button size="s">Accept</Button>
          <Button size="s" look="soft" icon="edit">
            Edit
          </Button>
        </Buttons>
      </Case>
      <Case name="Not possible">
        <Buttons>
          <Button disabled>Ask Ben</Button>
          <Button look="soft" disabled>
            Decline
          </Button>
          <Button look="text" disabled>
            Skip
          </Button>
        </Buttons>
      </Case>
      <Case name="Busy">
        <Buttons>
          <Button busy>Ask Ben</Button>
          <Button look="soft" busy>
            Decline
          </Button>
          <Button
            busy={busy}
            onClick={() => {
              setBusy(true);
              setTimeout(() => setBusy(false), 1500);
            }}
          >
            Press to try it
          </Button>
        </Buttons>
      </Case>
      <Case name="Links">
        <Buttons>
          <LinkButton href="#buttons">See everyone and why</LinkButton>
          <LinkButton href="https://example.com" look="soft" outside>
            Join the call
          </LinkButton>
        </Buttons>
      </Case>
      <Case name="Only an icon">
        <Buttons>
          <IconButton icon="more" label="More" />
          <IconButton icon="edit" label="Edit" look="well" />
          <IconButton icon="bell" label="Notifications, 3 new" mark={3} />
          <IconButton icon="trash" label="Remove" disabled />
        </Buttons>
      </Case>
    </>
  );
}

function Fields() {
  const [kind, setKind] = useState<"learn" | "swap" | "together">("learn");
  return (
    <div className="two">
      <Form label="Without faults" action={async () => {}} done="Saved." keep>
        <TextField
          name="display_name"
          label="Name"
          hint="Everyone in your communities sees it."
          defaultValue="Asha"
        />
        <TextField name="city" label="City" optional placeholder="For example Mysuru" />
        <PasswordField
          name="password"
          label="Password"
          hint="At least 10 characters"
          autoComplete="off"
        />
        <Select
          name="level"
          label="My level now"
          empty="Choose one"
          options={["New to it", "Basics", "Working", "Advanced"].map((label, value) => ({
            value,
            label,
          }))}
        />
        <TextArea
          name="message"
          label="Message to Ben"
          optional
          maxLength={80}
          placeholder="What would you like to work on?"
          defaultValue="I would like to understand auto layout"
        />
        <TextField label="Not open to change" defaultValue="asha@example.com" disabled />
        <SubmitButton>Save changes</SubmitButton>
      </Form>
      <div className="stack">
        <Form
          label="Refused by the server"
          keep
          action={async () => {
            await new Promise((done) => setTimeout(done, 600));
            throw new Refusal(422, "invalid", "Some of this cannot be saved.", [
              { field: "code", message: "This code has expired. Ask for a new one." },
            ]);
          }}
        >
          <TextField name="code" label="Invite code" defaultValue="RIVER-2041" />
          <SubmitButton look="soft">Join, and be refused</SubmitButton>
        </Form>
        <TextField
          label="Email"
          defaultValue="asha@"
          error="Write the whole address, for example asha@example.com."
        />
        <Checkbox label="Remember me" hint="Not on a shared computer" defaultChecked />
        <Checkbox label="I can teach this" />
        <Checkbox label="Cannot be changed" disabled />
        <Switch
          label="Show me to people outside my communities"
          hint="You can turn this off at any time."
          defaultChecked
        />
        <Switch label="Only people who share a language with me" />
        <Switch label="Cannot be changed" disabled />
        <RadioCards
          legend="How do you want to meet?"
          value={kind}
          onChange={setKind}
          options={[
            { value: "learn", title: "Learn", text: "Ben teaches you Figma" },
            { value: "swap", title: "Swap", text: "Then you teach Ben SQL" },
            {
              value: "together",
              title: "Learn side by side",
              text: "Ben is not learning this now",
              disabled: true,
            },
          ]}
        />
      </div>
    </div>
  );
}

function Lists() {
  const [one, setOne] = useState<Option | null>(null);
  const [country, setCountry] = useState<Option | null>({ value: "IN", label: "India" });
  const [many, setMany] = useState<Option[]>(
    languages.filter((all) => ["kn", "en"].includes(all.value)),
  );
  const [college, setCollege] = useState<Option | null>(null);
  return (
    <div className="two">
      <Combobox
        label="What do you want to learn?"
        options={skills}
        value={one}
        onChange={setOne}
        placeholder="Choose a skill"
        taken={["Java"]}
      />
      <Combobox
        label="Country"
        optional
        hint={`${countries.length} to search in`}
        options={countries}
        value={country}
        onChange={setCountry}
      />
      <MultiCombobox
        label="Which languages can you learn in?"
        options={languages}
        value={many}
        onChange={setMany}
        max={4}
        placeholder="Add a language"
      />
      <Combobox
        label="Institution"
        optional
        hint="Not checked. You can add yours."
        value={college}
        onChange={setCollege}
        search={async (words) => {
          await new Promise((done) => setTimeout(done, 400));
          return COLLEGES.filter((all) => all.label.toLowerCase().includes(words.toLowerCase()));
        }}
        create={{
          label: (words) => `Add “${words}”`,
          act: (words) => setCollege({ value: "new", label: words }),
        }}
      />
      <Combobox
        label="With a fault"
        options={skills}
        value={null}
        onChange={() => {}}
        error="Choose a skill first."
      />
      <Combobox
        label="Not open to change"
        options={skills}
        value={skills[0] ?? null}
        onChange={() => {}}
        disabled
      />
    </div>
  );
}

function Choices() {
  const [view, setView] = useState("picture");
  const [time, setTime] = useState("60");
  const [tab, setTab] = useState("coming");
  const [free, setFree] = useState(true);
  const [swap, setSwap] = useState(false);
  const [step, setStep] = useState(2);
  const steps = ["Community", "Learn", "Free time", "Languages", "Studies", "Teach", "Portrait"];
  return (
    <>
      <Case name="Another view">
        <Buttons>
          <Segmented
            label="Show people as"
            value={view}
            onChange={setView}
            options={[
              { value: "picture", label: "Picture", icon: "links" },
              { value: "table", label: "Table", icon: "table" },
            ]}
          />
          <Segmented
            label="Length"
            value={time}
            onChange={setTime}
            options={["30", "45", "60"].map((value) => ({ value, label: `${value} min` }))}
          />
        </Buttons>
      </Case>
      <Case name="Filters">
        <Buttons>
          <FilterChip on={free} onChange={setFree} icon="clock">
            Free when I am
          </FilterChip>
          <FilterChip on={swap} onChange={setSwap} icon="swap">
            Can swap
          </FilterChip>
          <FilterChip on={false} onChange={() => {}} icon="place" disabled>
            In my city
          </FilterChip>
        </Buttons>
      </Case>
      <Case name="Tabs">
        <Tabs
          label="Sessions"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "coming", label: "Coming", content: <p>Two sessions this week.</p> },
            { value: "asked", label: "Requests", number: 2, content: <p>Two to answer.</p> },
            { value: "past", label: "Past", content: <p>Nothing yet.</p> },
          ]}
        />
      </Case>
      <Case name="Steps">
        <Stepper
          now={step}
          steps={steps.map((label, i) => ({ label, done: i < 4 && i !== step, href: "#choices" }))}
        />
        <Buttons>
          <Button size="s" look="soft" onClick={() => setStep((step + 1) % steps.length)}>
            Next step
          </Button>
        </Buttons>
      </Case>
    </>
  );
}

function Overlays() {
  const [open, setOpen] = useState<"dialog" | "sheet">();
  const [language, setLanguage] = useState<Option | null>(null);
  return (
    <Buttons>
      <Button look="soft" onClick={() => setOpen("dialog")}>
        Dialog
      </Button>
      <Dialog
        open={open === "dialog"}
        onClose={() => setOpen(undefined)}
        title="Add a language"
        footer={<Button onClick={() => setOpen(undefined)}>Add</Button>}
      >
        <Combobox label="Language" options={languages} value={language} onChange={setLanguage} />
      </Dialog>
      <Button look="soft" onClick={() => setOpen("sheet")}>
        Sheet
      </Button>
      <Sheet open={open === "sheet"} onClose={() => setOpen(undefined)} title="Ben">
        <Reasons reasons={HELPS} name="Ben" />
      </Sheet>
      <ConfirmDialog
        open={(start, busy) => (
          <Button look="soft" busy={busy} onClick={start}>
            Confirm
          </Button>
        )}
        title="Cancel this session?"
        prepare={async () => ({ people: 2 })}
        body={(found) => (
          <p>{found.people} people are told, and the time is free again. This cannot be undone.</p>
        )}
        confirm="Cancel the session"
        keep="Keep it"
        act={async () => say("The session is cancelled.")}
      />
      <Popover title="Your communities" trigger={<Button look="soft">Popover</Button>}>
        <p>Riverside Makers Club</p>
      </Popover>
      <Menu
        align="start"
        trigger={
          <Button look="soft" icon="more">
            Menu
          </Button>
        }
        head={<b>Asha</b>}
        items={[
          { label: "Profile", icon: "person", href: "#people" },
          { label: "Settings", icon: "settings", href: "#states" },
          { label: "Not possible now", icon: "lock", disabled: true, act: () => {} },
          "line",
          { label: "Block Ben", icon: "block", danger: true, act: () => say("Blocked.") },
        ]}
      />
      <Tooltip text="By their own account. Peerloom does not test anyone.">
        <Button look="text">Tooltip</Button>
      </Tooltip>
      <Button look="soft" onClick={() => say("Your request was sent.")}>
        Message
      </Button>
      <Button
        look="soft"
        onClick={() => say("Python was removed.", { undo: () => say("Python is back.") })}
      >
        Message with undo
      </Button>
    </Buttons>
  );
}

function People() {
  return (
    <>
      <Case name="Sizes">
        <div className="faces">
          {(["s", "m", "l", "xl"] as const).map((size) => (
            <Portrait key={size} of={RAVI} size={size} />
          ))}
          {(["s", "m", "l", "xl"] as const).map((size) => (
            <Portrait key={size} of={TARA} size={size} />
          ))}
        </div>
      </Case>
      <Case name="Tall, with a drawing or initials">
        <ul className="tall">
          {[BEN, TARA, CHEN, ODA].map((one) => (
            <li key={one.display_name}>
              <a href="#people">
                <Portrait of={one} size="fill" />
                <b>{one.display_name}</b>
              </a>
            </li>
          ))}
        </ul>
      </Case>
      <Case name="In a row">
        <div className="stack">
          <PersonChip of={BEN} text="Teaches Figma" href="#people" />
          <PersonChip of={ODA} text="You are both new to Python" />
          <PersonChip of={LONG} text="Wants SQL" />
          <Crowd people={[ASHA, TARA, RAVI, ODA, CHEN, BEN]} />
          <Place city="Bengaluru" country="IN" />
        </div>
      </Case>
      <Case name="What goes from whom to whom">
        <div className="two">
          <Panel>
            <Exchange other={BEN} me={ASHA} myName="You" learns="Figma" gives="SQL" />
          </Panel>
          <Panel>
            <Exchange other={TARA} me={ODA} myName="You" together="Machine learning" />
          </Panel>
        </div>
      </Case>
      <Case name="Every drawing">
        <div className="faces">
          {Array.from({ length: 24 }, (_, i) => (
            <Portrait key={i} of={person(`Drawing ${i + 1}`, i + 1)} />
          ))}
        </div>
      </Case>
    </>
  );
}

function Skills() {
  return (
    <>
      <Case name="Skills">
        <Buttons>
          <SkillTag way="learn">Figma</SkillTag>
          <SkillTag way="teach">SQL</SkillTag>
          <SkillTag way="both">Python</SkillTag>
          <SkillTag href="#skills-and-levels">Rust</SkillTag>
          <SkillTag way="learn" onRemove={() => say("Removed.")}>
            Statistics
          </SkillTag>
        </Buttons>
      </Case>
      <Case name="Short states">
        <Buttons>
          <Badge>Not checked</Badge>
          <Badge tone="ink">Today</Badge>
          <Badge tone="cobalt" icon="seat">
            2 seats free
          </Badge>
          <Badge tone="butter" icon="clock">
            Both free
          </Badge>
          <Badge tone="blossom">Waiting for you</Badge>
          <Badge tone="mint" icon="check">
            Took place
          </Badge>
          <Badge tone="danger">Cancelled</Badge>
        </Buttons>
      </Case>
      <Case name="Levels">
        <div className="stack">
          {[0, 1, 2, 3].map((level) => (
            <LevelMeter key={level} level={level} target={level === 0 ? 2 : null} />
          ))}
        </div>
      </Case>
      <Case name="Where I am and want to be">
        <LevelPath label="Python" level={1} target={3} />
      </Case>
      <Case name="Beside someone else">
        <LevelPath label="Figma" level={0} other={{ name: "Ben", level: 3 }} />
      </Case>
    </>
  );
}

function ReasonsPart() {
  return (
    <>
      <Case name="Ben can teach you">
        <Reasons wide reasons={HELPS} name="Ben" />
      </Case>
      <Case name="Oda is learning too">
        <Reasons wide reasons={LEARNS} name="Oda" />
      </Case>
      <Case name="Limits, said openly">
        <Reasons wide reasons={[]} warnings={LIMITS} name="Oda" />
      </Case>
      <Case name="From another place">
        <Reasons reasons={[reason("shared_time")]} name="Lukas" rough />
      </Case>
      <Case name="Kinds of partner">
        <div className="stack">
          {Object.values(RELATIONSHIPS).map((one) => (
            <p key={one.name}>
              <Icon name={one.icon} /> <b>{one.name}.</b> {one.says}.
            </p>
          ))}
        </div>
      </Case>
    </>
  );
}

function Times() {
  const day = (back: number) => {
    const { year, month, date } = addDays(read(new Date(), ZONE), -back);
    return `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  };
  return (
    <>
      <Case name="Alone">
        <div className="stack">
          <When from={at(1, 18)} to={at(1, 19)} zone={ZONE} />
          <When from={at(5, 18)} to={at(5, 19)} zone={ZONE} />
          <When from={at(5, 18)} to={at(5, 19)} zone={ZONE} short />
        </div>
      </Case>
      <Case name="For two people">
        <div className="three">
          <TimeRange
            from={at(3, 18)}
            to={at(3, 19)}
            zone={ZONE}
            other={{ name: "Lukas", zone: "Europe/Berlin" }}
          />
          <TimeRange
            from={at(3, 8)}
            to={at(3, 9)}
            zone={ZONE}
            other={{ name: "Noah", zone: "America/Toronto" }}
          />
          <TimeRange from={at(3, 18)} to={at(3, 19)} zone={ZONE} other={{ name: "Ben", zone: ZONE }} />
        </div>
      </Case>
      <Case name="Days with learning">
        <StreakDots
          label="The last seven days"
          days={[6, 5, 4, 3, 2, 1, 0].map((back) => ({
            day: day(back),
            active: ![5, 0].includes(back),
          }))}
        />
      </Case>
    </>
  );
}

function Calendars() {
  const today = read(new Date(), ZONE);
  const [day, setDay] = useState<Day | null>(null);
  const [picked, setPicked] = useState("c");
  const monday = addDays(today, -weekdayOf(today));
  const block = (key: string, on: number, from: number, to: number, more: Partial<Block>): Block => ({
    key,
    day: addDays(monday, on),
    from: from * 60,
    to: to * 60,
    tone: "shared",
    label: "",
    ...more,
  });
  const blocks = [
    block("a", 1, 18.5, 21, { tone: "shared", text: "Both free", label: "Both free, 18:30 to 21:00" }),
    block("b", 1, 18.5, 19.5, {
      tone: "plan",
      text: "Figma with Ravi",
      label: "Figma with Ravi, 18:30 to 19:30",
      href: "#month-and-week",
    }),
    block("c", 3, 18, 19, {
      tone: "shared",
      text: "18:00",
      label: "Thursday at 18:00",
      onPick: () => setPicked("c"),
      pressed: picked === "c",
    }),
    block("d", 3, 19, 20, {
      tone: "shared",
      text: "19:00",
      label: "Thursday at 19:00",
      onPick: () => setPicked("d"),
      pressed: picked === "d",
    }),
    block("e", 5, 9, 11, { tone: "mine", text: "You", label: "You are free, 9:00 to 11:00" }),
    block("f", 5, 14, 16, { tone: "theirs", text: "Ben", label: "Ben is free, 14:00 to 16:00" }),
    block("g", 6, 10, 11.5, {
      tone: "ask",
      text: "Mina asks",
      label: "Mina asks for SQL, 10:00 to 11:30",
      href: "#month-and-week",
    }),
  ];
  return (
    <div className="calendars">
      <div>
        <MonthCalendar
          today={today}
          value={day}
          onChange={setDay}
          marked={(one) => [1, 3].includes(weekdayOf(one)) && !sameDay(one, today)}
          markSays="both free"
        />
        <p className="soft">The marked days are when you and Ben are both free.</p>
      </div>
      <WeekGrid start={today} zone={ZONE} blocks={blocks} />
    </div>
  );
}

function Comparison() {
  const people = [
    { of: BEN, teaches: "Figma", level: 3, free: "Tue, Thu", swap: "SQL", goal: true },
    { of: CHEN, teaches: "Python", level: 2, free: "Tue", swap: null, goal: false },
    { of: LONG, teaches: "Figma", level: 2, free: null, swap: null, goal: true },
    { of: ODA, teaches: null, level: 0, free: "Wed", swap: null, goal: false },
  ];
  const [chosen, setChosen] = useState("Ben");
  return (
    <DataTable
      caption="People who fit you"
      rows={people}
      keyOf={(row) => row.of.display_name}
      selected={chosen}
      onSelect={setChosen}
      columns={[
        { key: "who", title: "Person", cell: (row) => <PersonChip of={row.of} size="s" /> },
        {
          key: "what",
          title: "For you",
          cell: (row) => (row.teaches ? `Teaches ${row.teaches}` : "Learns Python too"),
        },
        {
          key: "level",
          title: "Their level",
          wideOnly: true,
          cell: (row) => <LevelMeter level={row.level} />,
        },
        { key: "free", title: "Both free", cell: (row) => row.free ?? <NotKnown /> },
        {
          key: "swap",
          title: "Wants from you",
          wideOnly: true,
          cell: (row) => row.swap ?? <NotKnown>Nothing yet</NotKnown>,
        },
        {
          key: "goal",
          title: "Your goal",
          wideOnly: true,
          cell: (row) => (row.goal ? "Fits" : <NotKnown>No goal set</NotKnown>),
        },
      ]}
    />
  );
}

function Panels() {
  return (
    <>
      <div className="panels">
        <Panel tone="cobalt" label="Next session" className="panel-next">
          <p>
            <When from={at(3, 18)} to={at(3, 19)} zone={ZONE} />
          </p>
          <h3>Learn Figma with Ravi</h3>
          <p className="soft">Bring one page of the portfolio</p>
          <Portrait of={RAVI} size="fill" shape="bare" />
        </Panel>
        <Panel tone="blossom" label="A question" className="stack">
          <Portrait of={TARA} size="l" />
          <h3>Tara would like you to teach SQL</h3>
          <Buttons>
            <Button>Accept</Button>
            <Button look="soft">Decline</Button>
          </Buttons>
        </Panel>
        <Panel tone="butter">
          <h3>Tara has your request</h3>
          <p>Nothing is booked until Tara says yes.</p>
        </Panel>
        <Panel tone="line">
          <h3>One thing among others</h3>
          <p className="soft">An outline, when colour would be too much.</p>
        </Panel>
      </div>
      <Rows label="Later sessions">
        <Row
          start={<PersonChip of={CHEN} text="Python, you learn" />}
          end={<When from={at(6, 11)} to={at(6, 12)} zone={ZONE} />}
        >
          {null}
        </Row>
        <Row start={<DayBlock at={at(8, 18)} zone={ZONE} />} end={<Badge tone="mint">Took place</Badge>}>
          <b>SQL with Ben</b>
          <small>You taught</small>
        </Row>
      </Rows>
      <div className="stack">
        <Notice title="Nobody else can see this">Your goals stay with you.</Notice>
        <Notice tone="good">Your answer is saved.</Notice>
        <Notice
          tone="warn"
          title="The time changed meanwhile"
          action={
            <Button size="s" look="soft">
              See the new time
            </Button>
          }
        >
          Ben moved this session to Friday.
        </Notice>
        <Notice tone="danger">You already have a session at that time.</Notice>
      </div>
    </>
  );
}

function States() {
  const reload = async () => {};
  const waiting: Loaded<string> = { loading: true, reload };
  return (
    <>
      <EmptyState
        title="Nobody can teach you Rust here yet"
        action={<Button icon="together">Find someone who is learning too</Button>}
      >
        Two others want to learn it. You could start together.
      </EmptyState>
      <ErrorState
        error={new Refusal(503, "unavailable", "The server is busy. Try again in a moment.")}
        retry={reload}
      />
      <div className="two">
        <EmptyState small title="No notes yet">
          Write down what you agreed.
        </EmptyState>
        <ErrorState small error={new Refusal(404, "not_found", "Not found")} />
      </div>
      <Case name="Loading">
        <div className="stack">
          <Show of={waiting}>{(text) => text}</Show>
          <Skeleton shape="row" times={2} />
          <Skeleton shape="people" times={4} />
        </div>
      </Case>
    </>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Kit />);
