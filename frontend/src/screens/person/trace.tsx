// The shortest chain of people and skills between two people, as a line and as sentences.
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import type { Link, Path, Ref, SkillRef } from "../../types";
import { Portrait, SkillTag } from "../../ui";
import "./trace.css";

const isPerson = (node: Ref | SkillRef): node is Ref => "display_name" in node;

/** Forwards and backwards, because a chain can pass a link from its end to its start. */
const WORDS: Record<Link["kind"], [string, string]> = {
  teaches: ["can teach", "is taught by"],
  wants: ["wants to learn", "is wanted by"],
  learned: ["learned", "was learned by"],
  related: ["is related to", "is related to"],
  needed_first: ["is needed before", "builds on"],
};
const YOURS: Partial<Record<Link["kind"], string>> = {
  teaches: "can teach",
  wants: "want to learn",
  learned: "learned",
};

/** `here` is the person whose page this is, who needs no link. */
export function Trace({ path, here }: { path: Path; here?: string }) {
  const { user } = useMe();
  const links = useLinks();
  const nodes = new Map(path.nodes.map((node) => [node.id, node]));
  const mine = path.nodes[0]!.id;
  const nameOf = (id: string) => {
    const node = nodes.get(id);
    if (!node) return "someone";
    return isPerson(node) ? node.display_name : node.name;
  };
  const steps = path.nodes.map((node, n) => {
    const next = path.nodes[n + 1];
    const link =
      next &&
      path.links.find(
        (one) =>
          (one.source === node.id && one.target === next.id) ||
          (one.target === node.id && one.source === next.id),
      );
    const forwards = link?.source === node.id;
    const verb = !link
      ? null
      : node.id === mine && forwards
        ? (YOURS[link.kind] ?? WORDS[link.kind][0])
        : WORDS[link.kind][forwards ? 0 : 1];
    return { node, next, verb };
  });
  return (
    <ol className="person-trace">
      {steps.map(({ node, next, verb }) => (
        <li key={node.id} className={isPerson(node) ? "is-person" : "is-skill"}>
          <span className="person-trace-node">
            {node.id === mine ? (
              <>
                <Portrait of={user} shape="round" />
                <b>You</b>
              </>
            ) : isPerson(node) ? (
              <>
                <Portrait of={node} shape="round" />
                <b>
                  {node.id === here ? (
                    node.display_name
                  ) : (
                    <a href={links.person(node.id)}>{node.display_name}</a>
                  )}
                </b>
              </>
            ) : (
              <SkillTag>{node.name}</SkillTag>
            )}
          </span>
          {next && verb && (
            <span className="person-trace-verb">
              {verb}
              <span className="unseen"> {next.id === mine ? "you" : nameOf(next.id)}</span>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
