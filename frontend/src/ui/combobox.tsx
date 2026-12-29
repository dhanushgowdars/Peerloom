// Search in a long list, and choose one or several. The pattern is the combobox of shadcn/ui
// (MIT): a popover around cmdk.
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { useEffect, useId, useRef, useState } from "react";
import { asRefusal } from "../lib/api";
import { Spinner } from "./button";
import { describe, Field, type FieldProps } from "./field";
import { Icon } from "./icon";
import { useLayer } from "./layer";
import "./popover.css";
import "./combobox.css";

export type Option = { value: string; label: string; hint?: string; group?: string };

type Common = FieldProps & {
  /** The whole list. Leave it out with `search`. */
  options?: Option[];
  /** Ask the server instead, for example for institutions. */
  search?: (words: string, signal: AbortSignal) => Promise<Option[]>;
  /** Add what is not in the list, for example a new institution. */
  create?: { label: (words: string) => string; act: (words: string) => void };
  placeholder?: string;
  /** For forms: a hidden field with the value, or one for each value. */
  name?: string;
  disabled?: boolean;
  /** Values that cannot be chosen, because they are used elsewhere. */
  taken?: string[];
};

export function Combobox(
  props: Common & { value: Option | null; onChange: (chosen: Option | null) => void },
) {
  const { value, onChange, ...rest } = props;
  return (
    <Base
      {...rest}
      chosen={value ? [value] : []}
      onPick={(option) => onChange(option)}
      onClear={props.optional && value ? () => onChange(null) : undefined}
    />
  );
}

/** Several. What is chosen stands above the field, and each can be removed there. */
export function MultiCombobox(
  props: Common & { value: Option[]; onChange: (chosen: Option[]) => void; max?: number },
) {
  const { value, onChange, max = Number.POSITIVE_INFINITY, ...rest } = props;
  const full = value.length >= max;
  return (
    <Base
      {...rest}
      many
      full={full}
      hint={full ? `You have chosen ${max}, which is the most. Remove one first.` : props.hint}
      chosen={value}
      onPick={(option) =>
        onChange(
          value.some((one) => one.value === option.value)
            ? value.filter((one) => one.value !== option.value)
            : [...value, option],
        )
      }
    />
  );
}

/**
 * cmdk tells a screen reader the option that was marked before the search, not the one marked now.
 * This says the right one, each time that the list changes.
 */
function namesMarkedOption(list: HTMLElement | null) {
  if (!list) return;
  const say = () => {
    const marked = list.querySelector('[cmdk-item][aria-selected="true"]')?.id;
    for (const part of list.querySelectorAll("[cmdk-input], [cmdk-list]")) {
      if (part.getAttribute("aria-activedescendant") === (marked ?? null)) continue;
      if (marked) part.setAttribute("aria-activedescendant", marked);
      else part.removeAttribute("aria-activedescendant");
    }
  };
  const watch = new MutationObserver(say);
  watch.observe(list, {
    subtree: true,
    childList: true,
    attributeFilter: ["aria-selected", "aria-activedescendant"],
  });
  say();
  return () => watch.disconnect();
}

function useSearch(props: Common, words: string, open: boolean) {
  const { search } = props;
  const [found, setFound] = useState<{ items: Option[]; busy: boolean; failed?: string }>({
    items: [],
    busy: false,
  });
  const latest = useRef(search);
  latest.current = search;
  useEffect(() => {
    if (!open || !latest.current) return;
    const stop = new AbortController();
    setFound((before) => ({ items: before.items, busy: true }));
    const later = setTimeout(() => {
      latest.current?.(words, stop.signal).then(
        (items) => !stop.signal.aborted && setFound({ items, busy: false }),
        (error) =>
          !stop.signal.aborted &&
          setFound({ items: [], busy: false, failed: asRefusal(error).message }),
      );
    }, 200);
    return () => {
      clearTimeout(later);
      stop.abort();
    };
  }, [words, open]);
  return search ? found : { items: props.options ?? [], busy: !props.options };
}

function Base(
  props: Common & {
    chosen: Option[];
    many?: boolean;
    full?: boolean;
    onPick: (option: Option) => void;
    onClear?: () => void;
  },
) {
  const { chosen, many, full, onPick, name, error } = props;
  const id = useId();
  const layer = useLayer();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const { items, busy, failed } = useSearch(props, words, open) as {
    items: Option[];
    busy: boolean;
    failed?: string;
  };
  const isChosen = (option: Option) => chosen.some((one) => one.value === option.value);
  const groups = [...new Set(items.map((item) => item.group ?? ""))];
  const exact = items.some((item) => item.label.toLowerCase() === words.trim().toLowerCase());
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setWords("");
  };
  const { label, hint, optional, hideLabel } = props;
  return (
    <Field {...{ label, hint, error, optional, hideLabel, id }}>
      {many && chosen.length > 0 && (
        <ul className="ui-chosen" aria-label="Chosen">
          {chosen.map((one) => (
            <li key={one.value}>
              {one.label}
              <button
                type="button"
                aria-label={`Remove ${one.label}`}
                disabled={props.disabled}
                onClick={() => onPick(one)}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {name && chosen.map((one) => <input key={one.value} type="hidden" name={name} value={one.value} />)}
      <Popover.Root open={open} onOpenChange={change}>
        <span className="ui-with-end">
          <Popover.Trigger
            id={id}
            disabled={props.disabled || (full && !open)}
            className="ui-input ui-combo"
            aria-labelledby={`${id}-label ${id}-value`}
            {...describe(id, hint, error)}
          >
            <span
              id={`${id}-value`}
              className={many || !chosen.length ? "ui-combo-empty" : undefined}
            >
              {many ? (props.placeholder ?? "Add one") : (chosen[0]?.label ?? props.placeholder ?? "Choose one")}
            </span>
          </Popover.Trigger>
          {props.onClear && !props.disabled ? (
            <button
              type="button"
              className="ui-end"
              aria-label={`Clear ${chosen[0]?.label}`}
              onClick={props.onClear}
            >
              <Icon name="close" />
            </button>
          ) : (
            <span className="ui-end">
              <Icon name={many ? "plus" : "updown"} />
            </span>
          )}
        </span>
        <Popover.Portal container={layer}>
          <Popover.Content
            className="ui-pop is-list"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            aria-labelledby={`${id}-label`}
          >
            <Command
              ref={namesMarkedOption}
              label={typeof label === "string" ? label : undefined}
              shouldFilter={!props.search}
              loop
            >
              <div className="ui-search">
                <Icon name="find" />
                <Command.Input value={words} onValueChange={setWords} placeholder="Search" />
                {busy && <Spinner />}
              </div>
              <Command.List>
                {failed ? (
                  <p className="ui-none" role="alert">
                    {failed}
                  </p>
                ) : (
                  !busy && (
                    <Command.Empty className="ui-none">
                      {words ? `Nothing found for “${words}”` : "Write to search"}
                    </Command.Empty>
                  )
                )}
                {groups.map((group) => (
                  <Command.Group key={group} heading={group || undefined}>
                    {items
                      .filter((item) => (item.group ?? "") === group)
                      .map((item) => (
                        <Command.Item
                          key={item.value}
                          value={item.value}
                          keywords={[item.label, item.hint ?? ""]}
                          disabled={
                            props.taken?.includes(item.value) || (full && !isChosen(item))
                          }
                          onSelect={() => {
                            onPick(item);
                            if (!many) change(false);
                          }}
                        >
                          <span>
                            {item.label}
                            {item.hint && <small>{item.hint}</small>}
                          </span>
                          {isChosen(item) && (
                            <>
                              <Icon name="check" size={18} />
                              <span className="unseen">chosen</span>
                            </>
                          )}
                        </Command.Item>
                      ))}
                  </Command.Group>
                ))}
                {props.create && words.trim() && !exact && !busy && (
                  <Command.Item
                    forceMount
                    value={`create ${words}`}
                    onSelect={() => {
                      props.create?.act(words.trim());
                      change(false);
                    }}
                  >
                    <Icon name="plus" size={18} />
                    <span>{props.create.label(words.trim())}</span>
                  </Command.Item>
                )}
              </Command.List>
            </Command>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
