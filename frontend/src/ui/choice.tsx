// Ways to switch what a page shows, and to filter it.
import * as RadixTabs from "@radix-ui/react-tabs";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";
import "./choice.css";

/** The same thing, seen in another way: Picture or Table, Month or Week, 30 or 60 minutes. */
export function Segmented<T extends string>(props: {
  label: string;
  options: { value: T; label: ReactNode; icon?: IconName; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  /** Takes the whole width, in equal parts. */
  wide?: boolean;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      className={props.wide ? "ui-segmented is-wide" : "ui-segmented"}
      aria-label={props.label}
      value={props.value}
      // Pressing the chosen one again changes nothing.
      onValueChange={(next) => next && props.onChange(next as T)}
    >
      {props.options.map((one) => (
        <ToggleGroup.Item key={one.value} value={one.value} disabled={one.disabled}>
          {one.icon && <Icon name={one.icon} size={18} />}
          {one.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/** Different things in the same place. `content` is only drawn for the tab that is open. */
export function Tabs<T extends string>(props: {
  label: string;
  tabs: { value: T; label: ReactNode; number?: number; content: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <RadixTabs.Root
      className="ui-tabs"
      value={props.value}
      onValueChange={(next) => props.onChange(next as T)}
    >
      <RadixTabs.List aria-label={props.label} className="ui-tab-list">
        {props.tabs.map((one) => (
          <RadixTabs.Trigger key={one.value} value={one.value} className="ui-tab">
            {one.label}
            {Boolean(one.number) && <span className="ui-count">{one.number}</span>}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {props.tabs.map((one) => (
        <RadixTabs.Content key={one.value} value={one.value} className="ui-tab-content">
          {one.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

/** A filter that is on or off. Several can be on. */
export function FilterChip(props: {
  children: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  icon?: IconName;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="ui-chip"
      aria-pressed={props.on}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.on)}
    >
      <Icon name={props.on ? "check" : (props.icon ?? "plus")} size={18} />
      {props.children}
    </button>
  );
}

/**
 * Where someone is in a row of short steps. `now` counts from 0. Steps that were seen before can
 * be opened again with `href`.
 */
export function Stepper(props: {
  steps: { label: string; href?: string; done?: boolean }[];
  now: number;
  label?: string;
}) {
  const { steps, now } = props;
  return (
    <nav className="ui-steps" aria-label={props.label ?? "Steps"}>
      <p>
        Step {now + 1} of {steps.length}
        <b>{steps[now]?.label}</b>
      </p>
      <ol>
        {steps.map((step, i) => {
          const state = i === now ? "is-now" : step.done ? "is-done" : "";
          const inside = (
            <>
              {step.done && i !== now && <Icon name="check" size={14} />}
              {step.label}
              {step.done && <span className="unseen">, done</span>}
            </>
          );
          return (
            <li key={step.label} className={state} aria-current={i === now ? "step" : undefined}>
              {step.href && i !== now ? <a href={step.href}>{inside}</a> : <span>{inside}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
