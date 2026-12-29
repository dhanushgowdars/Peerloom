import * as Radix from "@radix-ui/react-popover";
import * as RadixTip from "@radix-ui/react-tooltip";
import { type ReactElement, type ReactNode, useState } from "react";
import { Sheet } from "./dialog";
import { useLayer } from "./layer";
import { usePhone } from "./media";
import "./popover.css";

type Props = {
  /** One button. It opens the panel, and says so to screen readers. */
  trigger: ReactElement;
  /** What the panel is, as its heading. */
  title: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "center" | "end";
  /** Also use the small panel on a phone, for something that fits in it. */
  small?: boolean;
};

/** A small panel at its button. On a phone it is a Sheet. */
export function Popover({ trigger, title, children, align = "start", small }: Props) {
  const [open, setOpen] = useState(false);
  const layer = useLayer();
  const phone = usePhone();
  const close = () => setOpen(false);
  const content = typeof children === "function" ? children(close) : children;
  if (phone && !small)
    return (
      <>
        <Radix.Root open={open} onOpenChange={setOpen}>
          <Radix.Trigger asChild>{trigger}</Radix.Trigger>
        </Radix.Root>
        <Sheet open={open} onClose={close} title={title}>
          {content}
        </Sheet>
      </>
    );
  return (
    <Radix.Root open={open} onOpenChange={setOpen}>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal container={layer}>
        <Radix.Content
          className="ui-pop"
          aria-label={title}
          align={align}
          sideOffset={8}
          collisionPadding={12}
        >
          <h2 className="ui-pop-title">{title}</h2>
          {content}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

/** A few words about the thing under the pointer or the focus. Never the only place for a fact. */
export function Tooltip({ text, children }: { text: ReactNode; children: ReactElement }) {
  const layer = useLayer();
  return (
    <RadixTip.Provider delayDuration={350}>
      <RadixTip.Root>
        <RadixTip.Trigger asChild>{children}</RadixTip.Trigger>
        <RadixTip.Portal container={layer}>
          <RadixTip.Content className="ui-tip" sideOffset={6} collisionPadding={12}>
            {text}
          </RadixTip.Content>
        </RadixTip.Portal>
      </RadixTip.Root>
    </RadixTip.Provider>
  );
}
