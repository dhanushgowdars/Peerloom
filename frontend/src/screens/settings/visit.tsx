import { linksFor } from "../../app/routes";
import { useMe, useSession } from "../../app/session";
import type { GuestEntered } from "../../contracts";
import { useAction } from "../../lib/action";
import { get, post } from "../../lib/api";
import { clock, read } from "../../lib/time";
import type { SignedIn } from "../../types";
import { Button, ConfirmDialog, LinkButton, Panel, Refused, say } from "../../ui";
import { useGuestsOnly } from "../landing/public";

/** For a guest, and for the sample account that every visitor shares. */
export function Visit() {
  const { user, guest } = useMe();
  const { enter, signOut } = useSession();
  const { busy, error, run } = useAction();
  const links = linksFor(null);
  const guestsOnly = useGuestsOnly();
  const createReal = () =>
    void run(async () => {
      await signOut();
      location.hash = links.register;
    });
  return (
    <>
      <Panel tone="butter" className="settings-visit">
        <h2>You are trying Peerloom as {user.display_name}</h2>
        <p>
          {guest
            ? `Everyone here is invented, and only you can see this copy. It is deleted after two hours without use, and after eight hours at the latest. If you stop now, it is kept until ${clock(read(guest.expires_at, user.time_zone).minutes)}.`
            : "Everyone here is invented. Every visitor shares this account, so its name, password and email cannot be changed."}
        </p>
        <div>
          {guest && (
            <ConfirmDialog
              open={(start, waiting) => (
                <Button look="ink" icon="reset" busy={waiting} onClick={start}>
                  Reset demo
                </Button>
              )}
              title="Reset the demo?"
              body={() => <p>Everything goes back to how it was when you entered.</p>}
              confirm="Reset demo"
              keep="Keep going"
              harmless
              act={async () => {
                const { space_id } = await post<GuestEntered>("/demo/reset");
                // Read again, because this answer does not say that it is a guest.
                enter(await get<SignedIn>("/me"), linksFor(space_id).home);
                say("The demo is as it was at the start.");
              }}
            />
          )}
          <LinkButton look="clear" href={links.guest}>
            {guest ? "Be someone else" : "Try your own copy"}
          </LinkButton>
        </div>
      </Panel>
      {!guestsOnly && (
        <section>
          <h2>Use it for real</h2>
          <p>
            With an account of your own you can change your name, email and password, join real
            communities and delete everything again. You start empty: nothing from here is taken along.
          </p>
          <Button look="soft" busy={busy} onClick={createReal}>
            Create a real account
          </Button>
          <Refused error={error} />
        </section>
      )}
    </>
  );
}
