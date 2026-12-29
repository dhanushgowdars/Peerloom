import type { Resource } from "../../contracts";
import { languageName } from "../../lib/names";
import { dayName } from "../../lib/time";
import { Button, Icon, Refused } from "../../ui";
import { KIND, levelRange, toDate, useMark } from "./facts";

export const Facts = (props: { of: Resource; short?: boolean; skill?: boolean }) => {
  const { of, short, skill } = props;
  return (
    <ul className="resources-facts">
      {skill && <li>{of.skill.name}</li>}
      <li>
        {KIND[of.kind][0]} by {of.publisher}
      </li>
      <li>{languageName(of.language)}</li>
      {!short && (
        <>
          <li>{levelRange(of)}</li>
          <li>
            Checked on{" "}
            {dayName(toDate(of.checked_on), { day: "numeric", month: "short", year: "numeric" })}
          </li>
        </>
      )}
    </ul>
  );
};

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
        icon={of.saved ? "check" : "save"}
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
      {/* A tick in the place of the kind, so that what is finished is seen at once. */}
      <span className="resources-kind">
        <Icon name={of.finished ? "check" : KIND[of.kind][1]} size={22} />
      </span>
      <div>
        <h4>
          <Outside of={of} />
        </h4>
        <Facts of={of} skill={skill} />
      </div>
      <Marks of={of} />
    </li>
  );
}
