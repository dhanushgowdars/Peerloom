import { linksFor } from "../../app/routes";
import { useMe } from "../../app/session";
import { fitTitle, LinkButton, Logo, Skeleton } from "../../ui";
import { DAYS, firstName } from "../../lib/names";
import { Figure } from "../profile/figure";
import { useMySkills } from "../profile/skills";
import { type Here, isTogether, useMembers, type useReach } from "./scene";

/** The end of the first steps: one real person, and the way to a request. */
export default function Ready(props: {
  here: Here | null;
  fits: ReturnType<typeof useReach>;
  back: string;
}) {
  const { here, fits, back } = props;
  const { user } = useMe();
  const mine = useMySkills(here?.api ?? null);
  const members = useMembers(here);
  const waiting = here && !(fits.ready && mine.data && members.data);
  const best = fits.items[0];
  const other = best && firstName(best.person.display_name);
  const alone = members.data?.length === 1;
  const wants = mine.data?.items.some((held) => held.direction === "learn");
  const none = linksFor(null);
  let title: string;
  let text: string;
  let act: { href: string; label: string };
  let more: { href: string; label: string } | undefined;
  if (best && here) {
    const shared = best.reasons.find((one) => one.code === "shared_time")?.times[0];
    title = fitTitle(best);
    text = shared
      ? `You are both free on ${DAYS[shared.weekday]} from ${shared.start} to ${shared.end}. Choose a time, and ${other} can say yes or no.`
      : `Choose a time, and ${other} can say yes or no.`;
    act = {
      href: here.links.ask(best.person.id, {
        skill: best.wanted.id,
        kind: isTogether(best) ? "together" : "learn",
      }),
      label: `Find a time with ${other}`,
    };
    more = { href: here.links.discover(), label: "See everyone who fits" };
  } else if (!here) {
    title = `Good to have you here, ${firstName(user.display_name)}`;
    text = "You learn with others in a community. Join one with a code, or start your own.";
    act = { href: none.welcome("community"), label: "Join or start a community" };
    more = { href: none.discover(), label: "Look beyond a community" };
  } else if (!wants) {
    title = "One thing is missing";
    text = "Say what you want to learn, and Peerloom looks for people who fit.";
    act = { href: none.welcome("learn"), label: "Choose a skill" };
    more = { href: here.links.home, label: "Go to the home page" };
  } else if (alone && here.my_role === "organiser") {
    title = "Now you need someone to learn with";
    text = `You are the only one in ${here.name}. Create a code, and send it to a few people.`;
    act = { href: here.links.community("invites"), label: "Invite people" };
    more = { href: here.links.home, label: "Go to the home page" };
  } else {
    title = "Nobody fits yet";
    text = `When someone in ${here.name} adds what you want to learn, you find them in Discover.`;
    act = { href: here.links.home, label: "Go to the home page" };
    more = { href: here.links.community(), label: "See who is here" };
  }
  return (
    <main className="welcome-ready" tabIndex={-1}>
      <header>
        <a href={here ? here.links.home : none.communities} aria-label="Peerloom, home">
          <Logo />
        </a>
        <a href={back}>Back to your answers</a>
      </header>
      {waiting ? (
        <Skeleton shape="lines" />
      ) : (
        <>
          <div className="welcome-ready-words">
            <h1>{title}</h1>
            <p>{text}</p>
            <div>
              <LinkButton look="butter" href={act.href}>
                {act.label}
              </LinkButton>
              {more && <a href={more.href}>{more.label}</a>}
            </div>
          </div>
          <div className="welcome-ready-people" aria-hidden="true">
            {best && <Figure of={best.person} />}
            <Figure of={user} />
          </div>
        </>
      )}
    </main>
  );
}
