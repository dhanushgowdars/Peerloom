// Blocking and reporting. Both say first what happens, and what does not.
import { useState } from "react";
import type { ReportReason } from "../../contracts";
import { post } from "../../lib/api";
import { firstName } from "../../lib/names";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  Form,
  RadioCards,
  say,
  Section,
  SubmitButton,
  TextArea,
} from "../../ui";

export type Whom = { space_id: string; membership_id: string } | { public_id: string };
/** Where I know them from. A block works there, and a private pair is known everywhere. */
export type Ground = "community" | "pair" | "outside";

const REASONS: { value: ReportReason; title: string }[] = [
  { value: "harassment", title: "They are rude, or bother me" },
  { value: "unsafe_link", title: "They sent an unsafe link" },
  { value: "pretending", title: "They pretend to be someone else" },
  { value: "spam", title: "They advertise, or send the same to many" },
  { value: "other", title: "Something else" },
];

function effects(ground: Ground, name: string): string[] {
  if (ground === "outside")
    return [
      "You will not see each other in Discover. If you share a community, they stay visible there.",
      "A contact that is waiting between you is closed.",
      "Neither of you can ask the other to connect.",
      "If you have or had a private space together, the block works everywhere, and ends that space.",
    ];
  if (ground === "pair")
    return [
      "You will not see each other in Discover, or in any community.",
      "Your private space ends. You can both still read it.",
      "Your coming sessions with each other there are cancelled.",
    ];
  return [
    "In your communities, you will not be suggested to each other or see each other in Connections.",
    "Neither of you can send the other a request, and waiting ones cannot be accepted.",
    `${name} stays in the list of members. Sessions that are agreed already are not cancelled.`,
    "Discover beyond your communities is separate, and this block does not reach it. Only if you have or had a private space together does it work everywhere, and end that space.",
  ];
}

const Effects = ({ ground, name }: { ground: Ground; name: string }) => (
  <ul className="person-effects">
    {effects(ground, name).map((one) => (
      <li key={one}>{one}</li>
    ))}
    <li>{name} is not told. You can undo the block in your settings.</li>
  </ul>
);

export function Safety(props: {
  whom: Whom;
  name: string;
  ground: Ground;
  onBlocked: () => void | Promise<void>;
}) {
  const { whom, ground, onBlocked } = props;
  const name = firstName(props.name);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>();
  const [block, setBlock] = useState(true);
  return (
    <Section title="If something is wrong">
      <p className="person-measure">
        You can block {name}, or report them to the people who run this service. They are not told
        about either.
      </p>
      <div className="person-act">
        <ConfirmDialog
          title={`Block ${name}?`}
          confirm={`Block ${name}`}
          open={(start, busy) => (
            <Button look="soft" icon="hidden" busy={busy} onClick={start}>
              Block {name}
            </Button>
          )}
          body={() => <Effects ground={ground} name={name} />}
          act={async () => {
            await post("/blocks", whom);
            say(`Blocked ${name}.`);
            await onBlocked();
          }}
        />
        <Button look="soft" icon="flag" onClick={() => setReporting(true)}>
          Report {name}
        </Button>
      </div>
      <Dialog open={reporting} onClose={() => setReporting(false)} title={`Report ${name}`}>
        <Form
          label={`Report ${name}`}
          action={async (data) => {
            await post("/reports", {
              ...whom,
              reason,
              detail: String(data.get("detail") ?? "").trim() || null,
              also_block: block,
            });
            say(block ? `Reported and blocked ${name}.` : `Reported ${name}.`);
            if (block) await onBlocked();
            setReporting(false);
          }}
        >
          <RadioCards
            legend="What is wrong?"
            name="reason"
            options={REASONS}
            value={reason}
            onChange={setReason}
          />
          <TextArea
            name="detail"
            label="What happened?"
            hint="Read only by the people who run this service."
            optional
            maxLength={1000}
            rows={3}
          />
          <Checkbox label={`Also block ${name}`} checked={block} onChange={setBlock} />
          {block && <Effects ground={ground} name={name} />}
          <p className="soft">
            The report keeps a copy of what you can both see now: their name, the requests, contacts
            and sessions between you, with their messages, notes and links. It stays if they change
            or delete it.
          </p>
          <SubmitButton look="danger">{block ? "Report and block" : "Report"}</SubmitButton>
        </Form>
      </Dialog>
    </Section>
  );
}
