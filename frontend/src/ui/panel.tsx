import type { ReactNode } from "react";
import "./panel.css";

/** The top of a page: what it is, one sentence, and what can be changed about the view. */
export function PageHead(props: { title: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="ui-head">
      <div>
        <h1>{props.title}</h1>
        {props.children && <div className="ui-head-text">{props.children}</div>}
      </div>
      {props.aside && <div className="ui-head-aside">{props.aside}</div>}
    </header>
  );
}

/** A part of a page, with its heading. No box: space and type are enough. */
export function Section(props: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section className="ui-section" id={props.id}>
      <header>
        <h2>{props.title}</h2>
        {props.aside}
      </header>
      {props.children}
    </section>
  );
}

/**
 * A field of colour for the one thing that matters now. Use at most one strong tone (cobalt,
 * butter, ink) in a view. `line` has an outline, `well` is for quiet parts.
 */
export function Panel(props: {
  children: ReactNode;
  tone?: "cobalt" | "butter" | "ink" | "blossom" | "mint" | "sky" | "well" | "line";
  /** Named, it is a region that screen readers can jump to. */
  label?: string;
  className?: string;
}) {
  const className = `ui-panel is-${props.tone ?? "well"} ${props.className ?? ""}`;
  return props.label ? (
    <section className={className} aria-label={props.label}>
      {props.children}
    </section>
  ) : (
    <div className={className}>{props.children}</div>
  );
}

/** Things of the same kind below each other, such as coming sessions. */
export const Rows = (props: { children: ReactNode; label?: string }) => (
  <ul className="ui-rows" aria-label={props.label}>
    {props.children}
  </ul>
);
export const Row = (props: { start?: ReactNode; end?: ReactNode; children: ReactNode }) => (
  <li className={props.start ? "ui-row has-start" : "ui-row"}>
    {props.start}
    <div>{props.children}</div>
    {props.end && <div className="ui-row-end">{props.end}</div>}
  </li>
);
