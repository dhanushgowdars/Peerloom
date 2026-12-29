import { useState } from "react";
import { useMe, useSession } from "../../app/session";
import { useAction } from "../../lib/action";
import { patch, post } from "../../lib/api";
import { HERE, zoneName } from "../../lib/time";
import type { SignedIn } from "../../types";
import {
  Button,
  Combobox,
  Form,
  PasswordField,
  Refused,
  SubmitButton,
  say,
  TextField,
} from "../../ui";

const ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone")].map((zone) => ({
  value: zone,
  label: zoneName(zone),
  hint: zoneName(zone) === zone ? undefined : zone,
}));

export function Account() {
  const { user } = useMe();
  const { enter, refresh } = useSession();
  const [zone, setZone] = useState(user.time_zone);
  return (
    <>
      <section>
        <h2>Name and time zone</h2>
        <p>People in your communities and private pairs see this name.</p>
        <Form
          keep
          done="Saved."
          action={async (data) => {
            await patch("/me", {
              display_name: String(data.get("display_name")).trim(),
              time_zone: zone,
            });
            await refresh();
          }}
        >
          <TextField
            name="display_name"
            label="Name others will see"
            required
            maxLength={80}
            autoComplete="name"
            defaultValue={user.display_name}
          />
          <Combobox
            label="Time zone"
            hint={
              zone === HERE
                ? "The same as this browser. All times are shown in it."
                : `All times are shown in it. This browser uses ${zoneName(HERE)}.`
            }
            value={{ value: zone, label: zoneName(zone) }}
            options={ZONES}
            onChange={(chosen) => chosen && setZone(chosen.value)}
          />
          <SubmitButton>Save</SubmitButton>
        </Form>
      </section>
      <section>
        <h2>Email</h2>
        <p>
          You sign in with <b>{user.email}</b>. Nobody else sees it.
        </p>
        <Form
          done="Email changed."
          action={async (data) => {
            enter(
              await post<SignedIn>("/me/email", {
                current_password: data.get("current_password"),
                email: String(data.get("email")).trim(),
              }),
            );
          }}
        >
          <TextField
            name="email"
            type="email"
            label="New email"
            hint="No message is sent to check it, so read it twice. With a mistake here you cannot sign in again."
            required
            maxLength={254}
            autoComplete="email"
          />
          <PasswordField
            name="current_password"
            label="Current password"
            required
            autoComplete="current-password"
          />
          <SubmitButton look="soft">Change email</SubmitButton>
          <p className="soft">Every other browser is signed out.</p>
        </Form>
      </section>
    </>
  );
}

export function Password() {
  const { enter } = useSession();
  return (
    <section>
      <p>Every other browser is signed out, and this one stays signed in.</p>
      <Form
        done="Password changed."
        action={async (data) => {
          enter(
            await post<SignedIn>("/me/password", {
              current_password: data.get("current_password"),
              new_password: data.get("new_password"),
            }),
          );
        }}
      >
        <PasswordField
          name="current_password"
          label="Current password"
          required
          autoComplete="current-password"
        />
        <PasswordField
          name="new_password"
          label="New password"
          hint="At least 10 characters"
          required
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
        />
        <SubmitButton>Change password</SubmitButton>
      </Form>
    </section>
  );
}

export function Devices() {
  const { enter } = useSession();
  const { busy, error, run } = useAction();
  return (
    <section>
      <p>
        Did you use a shared computer, or lose a phone? This signs you out in every browser except
        this one. Peerloom keeps no list of your devices.
      </p>
      <Button
        busy={busy}
        onClick={() =>
          void run(async () => {
            enter(await post<SignedIn>("/auth/sign-out-others"));
            say("Every other browser is signed out.");
          })
        }
      >
        Sign out every other browser
      </Button>
      <Refused error={error} />
    </section>
  );
}
