// Nobody to suggest: why, and what helps.
import { useLinks } from "../../app/space";
import type { Place } from "../../app/space";
import type { LearningPath } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { listOf } from "../../lib/names";
import type { Gap, Graph, MySkill, Suggestions } from "../../types";
import { Button, Crowd, Icon, LinkButton, Refused, say } from "../../ui";
import { choose, type Kind } from "./choices";
import { LearnTogether, SharedLanguage } from "./community";
import { placeName } from "./fit";
import "./nobody.css";

export function gapWords(gap: Gap): string {
  const why = [
    gap.closed && `${gap.closed} not taking requests`,
    gap.not_above && `${gap.not_above} not above your level`,
    gap.full && `${gap.full} with a full week`,
  ].filter((one) => typeof one === "string");
  return gap.teachers
    ? `Nobody can be suggested for ${gap.skill.name} now: ${listOf(why)}.`
    : `Nobody in this community teaches ${gap.skill.name} yet. An organiser can see this gap.`;
}

export function Nobody(props: {
  space: Place;
  data: Suggestions;
  kind: Kind;
  skill?: string;
  mine: MySkill[];
}) {
  const { space, data, kind, skill, mine } = props;
  const links = useLinks();
  const wanted = mine.filter((one) => one.direction === "learn");
  const hidden = data.hidden_by_language ?? 0;
  const beyond = links.discover({ reach: "beyond" });
  if (data.hints.includes("add_skills_to_learn") && !skill && !space.isPair)
    return <Start space={space} mine={mine} />;
  if (space.ended)
    return (
      <section className="discover-nobody">
        <div>
          <h2>This private space has ended</h2>
          <p>You can still read what is here, and agree nothing new.</p>
          <LinkButton look="ink" href={beyond}>
            Look for someone else
          </LinkButton>
        </div>
      </section>
    );
  if (space.isPair)
    return (
      <section className="discover-nobody">
        <div>
          <h2>Nothing fits the two of you yet</h2>
          <p>
            Something fits when one of you teaches what the other wants to learn, or when you both
            want to learn the same.
          </p>
          {data.gaps.map((gap) => (
            <p key={gap.skill.id}>
              Your partner cannot teach you {gap.skill.name} now, by the levels you both gave.
            </p>
          ))}
          <LinkButton look="ink" href={links.profile}>
            Change your skills here
          </LinkButton>
        </div>
      </section>
    );
  const [title, text] =
    kind === "exchange"
      ? [
          "Nobody to swap with yet",
          mine.some((one) => one.direction === "teach")
            ? "A swap needs someone who teaches what you want, and wants what you teach."
            : "A swap needs something that you can teach. It can be small.",
        ]
      : kind === "together"
        ? [
            skill ? `Nobody else is learning ${skill} yet` : "Nobody at your level yet",
            "You see people here when both of you agreed to learn together, and your levels are close.",
          ]
        : [
            skill ? `Nobody for ${skill} yet` : "Nobody fits yet",
            data.gaps.length ? "" : "Peerloom looks again each time you open this page.",
          ];
  return (
    <section className="discover-nobody">
      <div>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {data.gaps.map((gap) => (
          <p key={gap.skill.id}>{gapWords(gap)}</p>
        ))}
        <LearnTogether space={space} wanted={wanted} skill={data.gaps[0]?.skill.id} big />
        <div className="discover-nobody-next">
          {kind !== "any" && (
            <Button look="ink" onClick={() => choose({ kind: null })}>
              Show every kind of partner
            </Button>
          )}
          <LinkButton look={kind === "any" ? "ink" : "clear"} icon="globe" href={beyond}>
            Look beyond {placeName(space.name)}
          </LinkButton>
          {kind === "exchange" && (
            <LinkButton look="clear" href={links.profile}>
              Add something you can teach
            </LinkButton>
          )}
        </div>
        {hidden > 0 && <SharedLanguage hidden={hidden} only />}
      </div>
    </section>
  );
}

/** Someone who has not said yet what they want to learn. */
function Start({ space, mine }: { space: Place; mine: MySkill[] }) {
  const links = useLinks();
  const paths = useData<{ items: LearningPath[] }>("/paths");
  const teaches = mine.some((one) => one.direction === "teach");
  const others = useData<Graph>(teaches ? `${space.api}/graph?lens=help_others&limit=100` : null);
  const { busy, error, run } = useAction();
  const start = async (path: LearningPath) => {
    const done = await run(() =>
      post(`${space.api}/me/skills`, {
        skill_id: path.skill.id,
        direction: "learn",
        level: 0,
        target_level: 1,
        study_together: true,
      }),
    );
    if (done) say(`Added ${path.skill.name} to what you want to learn.`);
  };
  const open = (paths.data?.items ?? []).filter(
    (path) => !mine.some((one) => one.skill.id === path.skill.id),
  );
  return (
    <section className="discover-nobody is-start">
      <div>
        <h2>What would you like to learn?</h2>
        <p>
          People are suggested for something you want to learn. You can begin with
          nothing at all.
        </p>
        {open.length > 0 && (
          <ul className="discover-paths">
            {open.slice(0, 3).map((path) => (
              <li key={path.path}>
                <button type="button" aria-disabled={busy || undefined} onClick={() => void start(path)}>
                  <b>{path.skill.name}</b>
                  <span>from zero, in {path.steps.length} steps for two</span>
                  <Icon name="plus" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {open.length > 0 && (
          <p className="discover-small">
            It is added as new to you, with “learn together” on. You can change both in your
            profile.
          </p>
        )}
        <Refused error={error} />
        <div className="discover-nobody-next">
          <LinkButton look="ink" icon="plus" href={links.profile}>
            {open.length ? "Choose something else" : "Choose what to learn"}
          </LinkButton>
        </div>
      </div>
      {others.data && others.data.people_total > 0 && (
        <aside>
          <Crowd people={others.data.people} max={5} />
          <h3>
            {others.data.people_total === 1
              ? "1 person wants to learn what you teach"
              : `${others.data.people_total} people want to learn what you teach`}
          </h3>
          <LinkButton look="ink" href={`${links.connections}?lens=help_others`}>
            See who you can help
          </LinkButton>
        </aside>
      )}
    </section>
  );
}
