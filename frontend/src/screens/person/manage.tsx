import { go } from "../../app/routes";
import { type Place, useLinks } from "../../app/space";
import { useAction } from "../../lib/action";
import { get, patch, remove } from "../../lib/api";
import { count } from "../../lib/names";
import type { Leaving, Member } from "../../types";
import { Button, ConfirmDialog, Refused, say, Section } from "../../ui";
import { placeName } from "../discover/fit";

const effects = (found: Leaving) =>
  [
    found.sessions_cancelled && `${count(found.sessions_cancelled, "coming session")} cancelled`,
    found.seats_given_up && `${count(found.seats_given_up, "seat")} given up`,
    found.requests_closed && `${count(found.requests_closed, "request")} closed`,
    found.people_affected && `${count(found.people_affected, "other person", "other people")} affected`,
  ].filter((one): one is string => typeof one === "string");

/** Only for organisers. */
export function Manage({ space, person }: { space: Place; person: Member }) {
  const links = useLinks();
  const { busy, error, run } = useAction();
  const name = person.display_name;
  const path = `${space.api}/members/${person.id}`;
  const promote = person.role === "member";
  const change = async () => {
    if (await run(() => patch(path, { role: promote ? "organiser" : "member" })))
      say(`${name} is now ${promote ? "an organiser" : "a member"}.`);
  };
  return (
    <Section title="As an organiser">
      <p className="person-measure">
        {promote
          ? "An organiser can invite and remove people, and change the skills of this community."
          : `${name} is an organiser, and can invite and remove people.`}
      </p>
      <div className="person-act">
        <Button look="soft" icon="shield" busy={busy} onClick={() => void change()}>
          Make {name} {promote ? "an organiser" : "a member"}
        </Button>
        <ConfirmDialog
          title={`Remove ${name}?`}
          confirm={`Remove ${name}`}
          open={(start, waiting) => (
            <Button look="soft" icon="trash" busy={waiting} onClick={start}>
              Remove {name}
            </Button>
          )}
          prepare={() => get<Leaving>(`${path}/leaving-preview`)}
          body={(found) => (
            <>
              <p>
                The skills, goals and free time of {name} in {placeName(space.name)} will be deleted. This
                cannot be undone. To return, they need a new invite.
              </p>
              {effects(found).length ? (
                <ul className="person-effects">
                  {effects(found).map((one) => (
                    <li key={one}>{one}</li>
                  ))}
                </ul>
              ) : (
                <p>No sessions, requests or other people are affected.</p>
              )}
            </>
          )}
          act={async () => {
            await remove(path);
            say(`Removed ${name}.`);
            go(links.community());
          }}
        />
      </div>
      <Refused error={error} />
    </Section>
  );
}
