// What a page shows when there is nothing to show yet.
import type { ReactNode } from "react";
import type { Refusal } from "../lib/api";
import type { Loaded } from "../lib/data";
import { Button } from "./button";
import "./states.css";

/** Two people make Peerloom. Here one of them is still missing. */
const Missing = ({ failed }: { failed?: boolean }) => (
  <svg
    className={failed ? "ui-missing is-failed" : "ui-missing"}
    viewBox="0 0 132 92"
    width="132"
    height="92"
    aria-hidden="true"
  >
    <circle cx="46" cy="46" r="42" />
    <circle cx="86" cy="46" r="42" pathLength="96" />
  </svg>
);

/** Nothing here yet. Say what would be here, and give one next step. */
export function EmptyState(props: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** Inside a section, without the drawing. */
  small?: boolean;
}) {
  const { title, children, action, small } = props;
  return (
    <div className={small ? "ui-state is-small" : "ui-state"}>
      {!small && <Missing />}
      <div>
        {small ? <h3>{title}</h3> : <h2>{title}</h2>}
        {children && <div className="ui-state-text">{children}</div>}
        {action}
      </div>
    </div>
  );
}

/** Reading failed. It can be tried again, unless the thing does not exist. */
export function ErrorState(props: {
  error?: Refusal;
  retry?: () => unknown;
  small?: boolean;
  /** Nothing else is on the page, so it needs the heading and a way out. */
  page?: boolean;
}) {
  const { error, retry, small, page } = props;
  // Reading sends no input, so 422 can only be a mistake in the address.
  const gone = error?.status === 404 || error?.status === 422;
  const [title, text] = gone
    ? ["There is nothing at this address", "It may have been removed, or it is not open to you."]
    : error?.code === "offline"
      ? ["Peerloom cannot be reached", "Check your connection, and try again."]
      : ["This could not be loaded", error?.message ?? "Something went wrong."];
  return (
    <div className={small ? "ui-state is-small" : "ui-state"} role="alert">
      {!small && <Missing failed />}
      <div>
        {page ? <h1>{title}</h1> : small ? <h3>{title}</h3> : <h2>{title}</h2>}
        <div className="ui-state-text">{text}</div>
        {retry && !gone && (
          <Button look="soft" icon="reload" onClick={() => void retry()}>
            Try again
          </Button>
        )}
        {page && gone && (
          <a className="ui-button is-soft" href="#/">
            Go to Home
          </a>
        )}
      </div>
    </div>
  );
}

/** Grey shapes in the place of what is coming, so that the page does not jump. */
export function Skeleton(props: {
  shape?: "lines" | "row" | "panel" | "people" | "page";
  /** How many of them. */
  times?: number;
}) {
  const { shape = "lines", times = 3 } = props;
  return (
    <div className={`ui-skeleton is-${shape}`} role="status">
      <span className="unseen">Loading</span>
      {Array.from({ length: times }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

/**
 * The three states of something that is read, in one place.
 *
 *   <Show of={goals} waiting={<Skeleton shape="row" />}>{(data) => …}</Show>
 */
export function Show<T>(props: {
  of: Loaded<T>;
  waiting?: ReactNode;
  small?: boolean;
  /** Nothing else is on the page while this is read. */
  page?: boolean;
  children: (data: T) => ReactNode;
}) {
  const { of, waiting, small, page } = props;
  if (of.data !== undefined) return <>{props.children(of.data)}</>;
  if (of.error) return <ErrorState error={of.error} retry={of.reload} small={small} page={page} />;
  return <>{waiting ?? <Skeleton />}</>;
}
