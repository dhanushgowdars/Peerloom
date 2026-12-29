// Asking someone from outside to connect, and answering. There is no free text before both agree.
import type { ReactNode } from "react";
import { linksFor } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpaces } from "../../app/space";
import type { Contact, ContactKind, Discovery, Pair } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { firstName } from "../../lib/names";
import { dayWord } from "../../lib/time";
import type { Ref, SkillRef } from "../../types";
import {
  Button,
  ConfirmDialog,
  LinkButton,
  type Look,
  PersonChip,
  Portrait,
  Refused,
  Row,
  Rows,
  say,
  Section,
} from "../../ui";
import "./contacts.css";

export const useContacts = () => useData<{ items: Contact[] }>("/contacts");

/** What the other person reads. The server knows only these three sentences. */
export function sentence(kind: ContactKind, sender: string, skill: string): string {
  if (kind === "learn_from") return `${sender} would like to learn ${skill} from you.`;
  if (kind === "teach") return `${sender} offers to teach you ${skill}.`;
  return `${sender} would like to learn ${skill} together with you.`;
}

/** The same from my side, for a contact that I sent. */
const mySentence = (one: Contact, name: string) =>
  one.kind === "learn_from"
    ? `You asked ${name} to teach you ${one.skill.name}`
    : one.kind === "teach"
      ? `You offered to teach ${name} ${one.skill.name}`
      : `You asked ${name} to learn ${one.skill.name} together`;

export function AskToConnect(props: {
  person: Ref;
  skill: SkillRef;
  kind: ContactKind;
  look?: Look;
  label?: string;
}) {
  const { person, skill, kind } = props;
  const { user } = useMe();
  const mine = useData<Discovery>("/me/discovery");
  const name = firstName(person.display_name);
  return (
    <ConfirmDialog
      harmless
      title={`Ask ${name} to connect?`}
      confirm={`Ask ${name}`}
      open={(start, busy) => (
        <Button look={props.look ?? "butter"} icon="send" busy={busy} onClick={start}>
          {props.label ?? `Ask ${name} to connect`}
        </Button>
      )}
      body={() => (
        <div className="discover-ask">
          <p>{name} will read:</p>
          <blockquote>
            {sentence(kind, mine.data?.public_name || user.display_name, skill.name)}
          </blockquote>
          <p>
            They can open what you show in discovery, and answer within 7 days. If they accept, a
            private space for the two of you opens. There you each see the name that the
            other chose for discovery, their portrait and their time zone.
          </p>
        </div>
      )}
      act={async () => {
        await post("/contacts", { to: person.id, skill_id: skill.id, kind });
        say(`Asked ${name} to connect.`);
      }}
    />
  );
}

/** Accepted, and the private space of the two is still open. */
export function useConnected(contact?: Contact | null) {
  const { pairs } = useSpaces();
  if (contact?.status !== "accepted") return false;
  return Boolean(
    pairs.data?.items.some((one) => one.space_id === contact.space_id && !one.ended),
  );
}

/** Answer, take back, or go to the private space: whatever is possible now. */
export function ContactActions({ contact, ground }: { contact: Contact; ground?: "field" }) {
  const { guest } = useMe();
  const { busy, error, run } = useAction();
  const { pairs } = useSpaces();
  const name = firstName(contact.person.display_name);
  const act = async (what: "decline" | "withdraw", done: string) => {
    if (await run(() => post(`/contacts/${contact.id}/${what}`))) say(done);
  };
  const main: Look = ground === "field" ? "butter" : "main";
  const quiet: Look = ground === "field" ? "clear" : "soft";
  let buttons: ReactNode = null;
  if (contact.status === "accepted" && contact.space_id)
    buttons = pairs.data?.items.some((one) => one.space_id === contact.space_id) && (
      <LinkButton look={main} icon="lock" href={linksFor(contact.space_id).home}>
        Open your space with {name}
      </LinkButton>
    );
  else if (contact.status !== "pending") return null;
  else if (contact.i_sent)
    buttons = (
      <>
        {guest && (
          <Button
            look={main}
            icon="play"
            busy={busy}
            onClick={() =>
              void run(() => post("/demo/answer", { what: "contact", id: contact.id }))
            }
          >
            Demo: let {name} answer
          </Button>
        )}
        <Button look={quiet} busy={busy} onClick={() => void act("withdraw", "Withdrawn.")}>
          Withdraw
        </Button>
      </>
    );
  else
    buttons = (
      <>
        <ConfirmDialog
          harmless
          title={`Accept, and connect with ${name}?`}
          confirm="Accept"
          open={(start, waiting) => (
            <Button look={main} busy={waiting} onClick={start}>
              Accept
            </Button>
          )}
          body={() => (
            <div className="discover-ask">
              <p>
                <b>Your portrait and your time zone become visible to {name}.</b> Apart from that,
                they see only what you show in discovery, with the name that you chose there. You see the same of them.
              </p>
              <p>
                A private space for the two of you opens. There you agree on times and meet. Nobody
                else can see it, and either of you can leave it at any time.
              </p>
            </div>
          )}
          act={async () => {
            await post(`/contacts/${contact.id}/accept`);
            say(`Accepted. You and ${name} have a space of your own.`);
          }}
        />
        <Button look={quiet} busy={busy} onClick={() => void act("decline", "Declined.")}>
          Decline
        </Button>
      </>
    );
  return (
    <>
      <div className="discover-answer">{buttons}</div>
      <Refused error={error} />
    </>
  );
}

/** Someone waits for me: first on the page. */
export function ReceivedContacts({ items, zone }: { items: Contact[]; zone: string }) {
  const links = useLinks();
  const waiting = items.filter((one) => one.status === "pending" && !one.i_sent);
  if (!waiting.length) return null;
  return (
    <ul className="discover-received" aria-label="People who ask to connect">
      {waiting.map((one) => (
        <li key={one.id}>
          <Portrait of={one.person} size="l" />
          <div>
            <h2>{sentence(one.kind, one.person.display_name, one.skill.name)}</h2>
            <p>
              You can answer until {dayWord(one.expires_at, zone)}.{" "}
              {one.person.id !== one.id && (
                <a href={links.found(one.person.id)}>See what they show</a>
              )}
            </p>
          </div>
          <div>
            <ContactActions contact={one} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const ENDED: Partial<Record<Contact["status"], string>> = {
  declined: "Declined",
  withdrawn: "Withdrawn",
  expired: "Not answered in time",
  closed: "Closed",
};

export function OtherContacts({ items, zone }: { items: Contact[]; zone: string }) {
  const sent = items.filter((one) => one.status === "pending" && one.i_sent);
  const past = items.filter((one) => ENDED[one.status]);
  return (
    <>
      {sent.length > 0 && (
        <Section title="Waiting for an answer">
          <Rows>
            {sent.map((one) => (
              <Row
                key={one.id}
                start={<Portrait of={one.person} />}
                end={<ContactActions contact={one} />}
              >
                <b>{mySentence(one, one.person.display_name)}</b>
                <small>They can answer until {dayWord(one.expires_at, zone)}.</small>
              </Row>
            ))}
          </Rows>
        </Section>
      )}
      {past.length > 0 && (
        <details className="discover-past">
          <summary>Earlier contacts</summary>
          <ul>
            {past.map((one) => (
              <li key={one.id}>
                {one.i_sent
                  ? `${mySentence(one, one.person.display_name)}.`
                  : sentence(one.kind, one.person.display_name, one.skill.name)}{" "}
                <span className="soft">{ENDED[one.status]}.</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function Connected({ pairs }: { pairs: Pair[] }) {
  if (!pairs.length) return null;
  return (
    <Section title="Your private spaces">
      <ul className="discover-pairs">
        {pairs.map((pair) => (
          <li key={pair.space_id}>
            <PersonChip
              of={pair.partner}
              size="l"
              text={pair.ended ? "Ended. You can still read it." : "Only the two of you see it"}
              href={linksFor(pair.space_id).home}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}
