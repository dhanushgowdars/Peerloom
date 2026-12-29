import { useState } from "react";
import { post } from "./api";
import { PublicHead, SampleButtons } from "./landing";
import type { SignedIn } from "./types";
import { Form, HERE } from "./ui";

export const NEW_PASSWORD = "At least 10 characters";

export function EntryPage(props: {
  creating: boolean;
  enter: (answer: SignedIn, isNew?: boolean) => void;
}) {
  const { enter } = props;
  const [creating, setCreating] = useState(props.creating);
  return (
    <div className="public">
      <PublicHead />
      <main className="entry" tabIndex={-1}>
        <section>
          {creating ? (
            <>
              <h1>Create an account</h1>
              <p className="soft">You then join a class or club with its code, or start one.</p>
              <Form
                key="create"
                label="Create account"
                keep
                submit={async (v) =>
                  enter(
                    await post<SignedIn>("/auth/register", {
                      display_name: v.text("name"),
                      email: v.text("email"),
                      password: v.exact("password"),
                      time_zone: HERE,
                    }),
                    true,
                  )
                }
              >
                <label>
                  Name others will see
                  <input name="name" required maxLength={80} autoComplete="name" />
                </label>
                <label>
                  Email
                  <small>
                    Used only to sign in. Nobody else can see it, and no message is sent.
                  </small>
                  <input name="email" type="email" required autoComplete="username" />
                </label>
                <label>
                  Password
                  <small>{NEW_PASSWORD}</small>
                  <input name="password" type="password" required autoComplete="new-password" />
                </label>
              </Form>
            </>
          ) : (
            <>
              <h1>Sign in</h1>
              <Form
                key="sign-in"
                label="Sign in"
                keep
                submit={async (v) =>
                  enter(
                    await post<SignedIn>("/auth/sign-in", {
                      email: v.text("email"),
                      password: v.exact("password"),
                    }),
                  )
                }
              >
                <label>
                  Email
                  <input name="email" type="email" required autoComplete="username" />
                </label>
                <label>
                  Password
                  <input name="password" type="password" required autoComplete="current-password" />
                </label>
              </Form>
              <p className="soft small-text">
                Forgotten your password? The person who runs this server can set a new one.
              </p>
            </>
          )}
          <button type="button" className="btn text" onClick={() => setCreating(!creating)}>
            {creating ? "I already have an account" : "I need an account"}
          </button>
        </section>
        <aside>
          <h2>Look around first</h2>
          <p>
            The sample space is a club of 64 invented people, with nothing to fill in. It is cleared
            when the server restarts.
          </p>
          <SampleButtons enter={enter} />
        </aside>
      </main>
    </div>
  );
}
