import type { Resource } from "../../contracts";
import { languageName } from "../../lib/names";
import { Badge, Button, Icon, Refused } from "../../ui";
import { KIND, useMark } from "./facts";

export const Facts = ({ of }: { of: Resource }) => (
  <span className="resources-facts">
    {of.publisher}. {KIND[of.kind]} in {languageName(of.language)}.
  </span>
);

/** The title is the link. It leaves Peerloom, so it says that it opens a new tab. */
export const Outside = ({ of }: { of: Resource }) => (
  <a className="resources-outside" href={of.url} target="_blank" rel="noopener noreferrer">
    <span lang={of.language}>{of.title}</span>
    <Icon name="outside" size={16} />
    <span className="unseen"> (opens in a new tab)</span>
  </a>
);

export function Marks({ of }: { of: Resource }) {
  const { busy, error, mark } = useMark(of);
  return (
    <div className="resources-marks">
      <Button
        look="text"
        icon={of.saved ? "check" : "plus"}
        aria-pressed={of.saved}
        busy={busy}
        onClick={() => void mark({ saved: !of.saved }, of.saved ? "Not saved any more." : "Saved.")}
      >
        {of.saved ? "Saved" : "Save"}
        <span className="unseen">: {of.title}</span>
      </Button>
      <Button
        look="text"
        icon={of.finished ? "check" : "goal"}
        aria-pressed={of.finished}
        busy={busy}
        onClick={() =>
          void mark(
            { finished: !of.finished },
            of.finished ? "Not marked as finished any more." : "Marked as finished.",
          )
        }
      >
        {of.finished ? "Finished" : "Mark as finished"}
        <span className="unseen">: {of.title}</span>
      </Button>
      <Refused error={error} />
    </div>
  );
}

export function Lesson({ of, skill }: { of: Resource; skill?: boolean }) {
  return (
    <li className={of.finished ? "resources-lesson is-finished" : "resources-lesson"}>
      <div>
        <h3>
          <Outside of={of} />
        </h3>
        <p>
          <Facts of={of} />
          {skill && <Badge>{of.skill.name}</Badge>}
        </p>
      </div>
      <Marks of={of} />
    </li>
  );
}
