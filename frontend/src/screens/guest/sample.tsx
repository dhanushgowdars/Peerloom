import { linksFor } from "../../app/routes";
import { useSession } from "../../app/session";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import type { SignedIn } from "../../types";
import { Button, Refused } from "../../ui";

/** The sample club that every visitor shares. It is the only way to see the organiser's side. */
export function SharedSample() {
  const { me, enter } = useSession();
  const { busy, error, run } = useAction();
  if (me && !me.user.is_sample) return null;
  const open = (role: "member" | "organiser") => () =>
    void run(async () => enter(await post<SignedIn>("/auth/demo", { role }), linksFor(null).landing));
  return (
    <section className="guest-shared">
      <div>
        <h2>See what an organiser sees</h2>
        <p>
          The shared sample club has 64 invented people. Every visitor uses the same one, so others
          can see what you change there.
        </p>
      </div>
      <div>
        <div className="guest-actions">
          <Button look="soft" busy={busy} onClick={open("organiser")}>
            Open it as an organiser
          </Button>
          <Button look="text" disabled={busy} onClick={open("member")}>
            Open it as a member
          </Button>
        </div>
        {error?.status === 404 ? (
          <p role="alert">The shared sample club is not open on this server.</p>
        ) : (
          <Refused error={error} />
        )}
      </div>
    </section>
  );
}
