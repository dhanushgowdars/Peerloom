import * as Radix from "@radix-ui/react-dropdown-menu";
import type { ReactElement, ReactNode } from "react";
import { Icon, type IconName } from "./icon";
import { useLayer } from "./layer";
import "./popover.css";

export type MenuItem =
  | { label: string; icon?: IconName; danger?: boolean; disabled?: boolean; href: string }
  | { label: string; icon?: IconName; danger?: boolean; disabled?: boolean; act: () => void }
  | "line";

/** Actions behind one button. Arrow keys and first letters work. */
export function Menu(props: {
  trigger: ReactElement;
  items: MenuItem[];
  head?: ReactNode;
  align?: "start" | "end";
}) {
  const layer = useLayer();
  return (
    // Not modal: the modal kind writes a style into the page, which the security policy refuses.
    <Radix.Root modal={false}>
      <Radix.Trigger asChild>{props.trigger}</Radix.Trigger>
      <Radix.Portal container={layer}>
        <Radix.Content
          className="ui-pop is-menu"
          align={props.align ?? "end"}
          sideOffset={8}
          collisionPadding={12}
        >
          {props.head && <Radix.Label className="ui-menu-head">{props.head}</Radix.Label>}
          {props.items.map((item, i) => {
            if (item === "line")
              return <Radix.Separator key={`line${i}`} className="ui-menu-line" />;
            const inside = (
              <>
                {item.icon && <Icon name={item.icon} />}
                {item.label}
              </>
            );
            const className = item.danger ? "ui-menu-item is-danger" : "ui-menu-item";
            return "href" in item ? (
              <Radix.Item key={item.label} asChild disabled={item.disabled} className={className}>
                <a href={item.href}>{inside}</a>
              </Radix.Item>
            ) : (
              <Radix.Item
                key={item.label}
                className={className}
                disabled={item.disabled}
                onSelect={item.act}
              >
                {inside}
              </Radix.Item>
            );
          })}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
