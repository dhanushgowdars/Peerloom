import { type ReactNode, useEffect } from "react";
import { linksFor, replace, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useSpaces } from "../../app/space";
import { ErrorState, Icon, LinkButton, Logo, Skeleton, Stepper } from "../../ui";
import Ready from "./ready";
import { type Here, useHere, useReach } from "./scene";
import {
  Community,
  How,
  Languages,
  Learn,
  Portrait,
  Studies,
  Teach,
  Time,
} from "./steps";
import "./welcome.css";

/** `needs`: it belongs to a community, so there is nothing to save it in before one is joined. */
const STEPS = [
  { step: "community", label: "Community", show: Community },
  { step: "learn", label: "Learn", show: Learn, needs: true },
  { step: "time", label: "Free time", show: Time, needs: true },
  { step: "languages", label: "Languages", show: Languages },
  { step: "how", label: "How", show: How },
  { step: "studies", label: "Studies", show: Studies },
  { step: "teach", label: "Teach", show: Teach, needs: true },
  { step: "portrait", label: "Portrait", show: Portrait },
];

/** The last step that was open, so that someone can come back to it. Nothing else is kept here. */
const place = (id: string) => `peerloom-welcome-${id}`;
function keep(id: string, step?: string) {
  try {
    if (step) localStorage.setItem(place(id), step);
    return localStorage.getItem(place(id));
  } catch {
    return null; // Then it begins at the first step.
  }
}

export type StepProps = {
  here: Here | null;
  /** The address of a step, for the same community or for one that was just joined. */
  to: (step: string, space?: string) => string;
  /** The step after this one. */
  next: string;
  frame: (parts: {
    title: string;
    text?: ReactNode;
    children: ReactNode;
    scene: ReactNode;
    /** Something was answered, so the button goes on. If not, it says what is skipped. */
    answered: boolean;
    skip?: string;
  }) => ReactNode;
};

export default function Welcome() {
  const { arg, query } = useRoute();
  const { user } = useMe();
  const { spaces } = useSpaces();
  const here = useHere();
  const fits = useReach(here);
  const chosen = query.get("in");
  const to = (step: string, space = chosen ?? undefined) =>
    `${linksFor(null).welcome(step)}${space ? `?in=${space}` : ""}`;

  const known = STEPS.some((one) => one.step === arg) || arg === "ready";
  useEffect(() => {
    if (known && arg) keep(user.id, arg);
    // Someone who has already gone elsewhere is not brought back.
    else if (location.hash.startsWith("#/welcome")) {
      const last = keep(user.id);
      const step = STEPS.some((one) => one.step === last) || last === "ready" ? last : null;
      replace(to(step ?? "community"));
    }
  }, [arg, known, user.id]);

  if (spaces.error && !spaces.data)
    return (
      <main className="app-alone" tabIndex={-1}>
        <ErrorState error={spaces.error} retry={spaces.reload} />
      </main>
    );
  if (!known || !spaces.data)
    return (
      <main className="app-alone" tabIndex={-1}>
        <Skeleton shape="page" />
      </main>
    );
  const leave = here ? here.links.home : linksFor(null).communities;
  if (arg === "ready") return <Ready here={here} fits={fits} back={to("portrait")} />;

  const steps = STEPS.filter((one) => here || !one.needs || one.step === arg);
  const now = steps.findIndex((one) => one.step === arg);
  const Step = steps[now]?.show;
  const next = to(steps[now + 1]?.step ?? "ready");
  if (!Step) return null;
  const canAsk = now > 1 && fits.items.length > 0;
  return (
    <main className="welcome" tabIndex={-1}>
      <div className="welcome-ask">
        <header>
          <a href={leave} aria-label="Peerloom, home" className="welcome-logo">
            <Logo />
          </a>
          <a href={leave}>Finish later</a>
        </header>
        <Stepper
          label="First steps"
          now={now}
          steps={steps.map((one, i) => ({
            label: one.label,
            href: to(one.step),
            done: i < now,
          }))}
        />
        <Step
          key={arg}
          here={here}
          to={to}
          next={next}
          frame={(parts) => (
            <>
              <section className="welcome-question" aria-labelledby="welcome-title">
                <h1 id="welcome-title" tabIndex={-1}>{parts.title}</h1>
                {parts.text && <div className="welcome-text">{parts.text}</div>}
                <div className="welcome-answer">{parts.children}</div>
              </section>
              {parts.scene}
              <footer>
                {now > 0 && (
                  <a className="welcome-back" href={to(steps[now - 1]?.step ?? "community")}>
                    <Icon name="back" /> <span>Back</span>
                  </a>
                )}
                <span />
                {canAsk && (
                  <LinkButton look="text" href={to("ready")}>
                    Find a time now
                  </LinkButton>
                )}
                <LinkButton href={next} look={parts.answered ? "main" : "soft"}>
                  {parts.answered ? "Continue" : (parts.skip ?? "Skip this step")}
                </LinkButton>
              </footer>
            </>
          )}
        />
      </div>
    </main>
  );
}
