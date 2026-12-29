import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Icon, type IconName } from "./icon";
import "./button.css";

/**
 * main: the one thing to do here. soft: another choice. ink, butter and clear: on a coloured
 * ground. text: a small step aside. danger: something is lost, always after a ConfirmDialog.
 */
export type Look = "main" | "soft" | "ink" | "butter" | "clear" | "text" | "danger";
type Shape = { look?: Look; size?: "m" | "s"; icon?: IconName; wide?: boolean };

const classes = ({ look = "main", size = "m", wide }: Shape, more?: string) =>
  ["ui-button", `is-${look}`, size === "s" && "is-small", wide && "is-wide", more]
    .filter(Boolean)
    .join(" ");

type ButtonProps = Shape &
  ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; ref?: Ref<HTMLButtonElement> };

/** While `busy`, it keeps its width and its focus, and does nothing. */
export function Button(props: ButtonProps) {
  const { look, size, icon, wide, busy, children, className, onClick, type, ...rest } = props;
  return (
    <button
      {...rest}
      type={type ?? "button"}
      className={classes({ look, size, wide }, className)}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => (busy ? event.preventDefault() : onClick?.(event))}
    >
      {icon && <Icon name={icon} size={size === "s" ? 18 : 20} />}
      {children}
      {busy && <Spinner />}
    </button>
  );
}

/** Goes somewhere. Looks like a button, but it is a link: it can be opened in a new tab. */
export function LinkButton(
  props: Shape & { href: string; children: ReactNode; className?: string; outside?: boolean },
) {
  const { look, size, icon, wide, href, children, className, outside } = props;
  return (
    <a
      href={href}
      className={classes({ look, size, wide }, className)}
      {...(outside && { target: "_blank", rel: "noopener noreferrer" })}
    >
      {icon && <Icon name={icon} size={size === "s" ? 18 : 20} />}
      {children}
      {outside && (
        <>
          <Icon name="outside" size={16} />
          <span className="unseen"> (opens in a new tab)</span>
        </>
      )}
    </a>
  );
}

/** Only an icon. The label is said aloud, and shown when the pointer rests on it. */
export function IconButton(
  props: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
    label: string;
    icon: IconName;
    look?: "plain" | "well" | "clear";
    ref?: Ref<HTMLButtonElement>;
    /** A number to show at its corner. Say what it counts in the label. */
    mark?: number;
  },
) {
  const { label, icon, look = "plain", className, mark, ...rest } = props;
  return (
    <button
      type="button"
      title={label}
      {...rest}
      aria-label={label}
      className={`ui-icon-button is-${look} ${className ?? ""}`}
    >
      <Icon name={icon} size={22} />
      {Boolean(mark) && <span className="ui-count">{mark}</span>}
    </button>
  );
}

export const Buttons = ({ children, end }: { children: ReactNode; end?: boolean }) => (
  <div className={end ? "ui-buttons is-end" : "ui-buttons"}>{children}</div>
);

export const Spinner = () => <span className="ui-spinner" aria-hidden="true" />;
