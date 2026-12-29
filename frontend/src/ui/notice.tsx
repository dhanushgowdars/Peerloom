import type { ReactNode } from "react";
import type { Refusal } from "../lib/api";
import { Icon, type IconName } from "./icon";
import "./notice.css";

type Tone = "info" | "good" | "warn" | "danger";
const ICONS: Record<Tone, IconName> = { info: "info", good: "check", warn: "warn", danger: "warn" };

/** One thing to know, in the page. `danger` is read out at once. */
export function Notice(props: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const { tone = "info", title } = props;
  return (
    <div className={`ui-notice is-${tone}`} role={tone === "danger" ? "alert" : undefined}>
      <Icon name={ICONS[tone]} />
      <div>
        {title && <b>{title}</b>}
        {props.children}
      </div>
      {props.action}
    </div>
  );
}

/** The refusal of a change, near the button that was pressed. */
export function Refused({ error }: { error?: Refusal }) {
  if (!error) return null;
  return (
    <Notice tone="danger">
      {error.message}
      {error.fields.length > 0 && ` ${error.fields.map((one) => one.message).join(". ")}`}
    </Notice>
  );
}
