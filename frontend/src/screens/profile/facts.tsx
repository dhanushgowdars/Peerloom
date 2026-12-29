// What someone says about themselves, in parts. The first steps and the profile use the same ones.
import { type FormEvent, type ReactNode, useState } from "react";
import { useMe } from "../../app/session";
import type { Comfort, LearnerProfile, Lists, Relationship } from "../../contracts";
import { useAction } from "../../lib/action";
import { get, patch, post } from "../../lib/api";
import { useData, useLists } from "../../lib/data";
import { languageName, nameIn } from "../../lib/names";
import {
  Button,
  Combobox,
  FilterChip,
  IconButton,
  type Option,
  Portrait,
  Refused,
  RELATIONSHIPS,
  Select,
  Switch,
  TextField,
} from "../../ui";
import { Pills } from "./pills";
import { type About, useSaving } from "./saving";


const options = (list?: Lists["languages"]): Option[] | undefined =>
  list?.map((one) => ({ value: one.code, label: one.name }));
const chosen = (list: Lists["languages"] | undefined, code: string | null | undefined) =>
  code ? { value: code, label: nameIn(list, code) } : null;

const COMFORT: { value: Comfort; label: string }[] = [
  { value: "conversational", label: "Conversational" },
  { value: "comfortable", label: "Comfortable" },
  { value: "fluent", label: "Fluent" },
];

/** A language in its own words, such as "ಕನ್ನಡ". */
export function ownName(code: string) {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code);
    return name && name !== code ? name : languageName(code);
  } catch {
    return languageName(code);
  }
}

export function Languages({ of, plain }: { of: About; plain?: boolean }) {
  const lists = useLists().data;
  // Chosen, but not saved before the person says how well they know it.
  const [asked, setAsked] = useState<string[]>([]);
  const spoken = of.shown?.languages ?? [];
  const has = [...spoken.map((one) => one.code), ...asked];
  const browser = navigator.language.split("-")[0] ?? "";
  const known = lists?.languages.some((one) => one.code === browser);
  const add = (code: string) => setAsked((before) => [...before.filter((c) => c !== code), code]);
  const row = (code: string, comfort?: Comfort) => {
    const name = nameIn(lists?.languages, code);
    return (
      <li key={code} aria-label={name}>
        <Pills
          legend={
            <>
              {name} {!comfort && <small>How well can you learn in it?</small>}
            </>
          }
          options={COMFORT}
          value={comfort}
          onChange={(next) => {
            void of.change({
              languages: comfort
                ? spoken.map((one) => (one.code === code ? { code, comfort: next } : one))
                : [...spoken, { code, comfort: next }],
            });
            setAsked((before) => before.filter((one) => one !== code));
          }}
        />
        <IconButton
          icon="close"
          label={`Remove ${name}`}
          onClick={() => {
            if (comfort) void of.change({ languages: spoken.filter((one) => one.code !== code) });
            setAsked((before) => before.filter((one) => one !== code));
          }}
        />
      </li>
    );
  };
  return (
    <div className="profile-fields">
      {has.length > 0 && (
        <ul className="profile-spoken">
          {spoken.map((one) => row(one.code, one.comfort))}
          {asked.map((code) => row(code))}
        </ul>
      )}
      {has.length < 8 && (
        <Combobox
          label={has.length ? "Add another language" : "Language"}
          placeholder="Search for a language"
          options={options(lists?.languages)}
          taken={has}
          value={null}
          onChange={(next) => next && add(next.value)}
        />
      )}
      {known && !has.includes(browser) && (
        <p className="profile-offer">
          <span>Your browser uses {languageName(browser)}.</span>
          <Button look="text" onClick={() => add(browser)}>
            Add {languageName(browser)}
          </Button>
        </p>
      )}
      {!plain && spoken.length > 0 && (
        <Switch
          label="Suggest only people who share a language with me"
          checked={of.shown?.only_shared_language}
          onChange={(on) => void of.change({ only_shared_language: on })}
        />
      )}
      <Combobox
        label="Language of videos and articles"
        optional
        placeholder="Any language"
        options={options(lists?.languages)}
        value={chosen(lists?.languages, of.shown?.resource_language)}
        onChange={(next) => void of.change({ resource_language: next?.value ?? null })}
      />
      <Refused error={of.error} />
    </div>
  );
}

const KINDS: { value: Relationship | "any"; label: string }[] = [
  { value: "mentor", label: RELATIONSHIPS.mentor.name },
  { value: "together", label: RELATIONSHIPS.together.name },
  { value: "exchange", label: RELATIONSHIPS.exchange.name },
  { value: "any", label: "Any of these" },
];

/** Which kind of partner comes first. It belongs to one community. */
export function Partner({ api }: { api: string }) {
  const { shown, change, error } = usePartner(api);
  return (
    <>
      <Pills
        legend="Who would you like to learn with?"
        options={KINDS}
        value={shown ? (shown.preferred_relationship ?? "any") : undefined}
        onChange={(kind) =>
          void change({ preferred_relationship: kind === "any" ? null : kind })
        }
      />
      <Refused error={error} />
    </>
  );
}
type Mine = { preferred_relationship: Relationship | null; weekly_limit: number };
export function usePartner(api: string | null) {
  const mine = useData<Mine>(api && `${api}/me`);
  return useSaving<Mine>(mine.data, async (part) => {
    await patch(`${api}/me`, part);
    await mine.reload();
  });
}

const toggled = <T,>(all: T[], one: T, on: boolean) =>
  on ? [...all, one] : all.filter((other) => other !== one);

export function Styles({ of }: { of: About }) {
  const lists = useLists().data;
  const styles = of.shown?.study_styles ?? [];
  return (
    <div className="profile-fields">
      <fieldset className="profile-chips">
        <legend>What helps you learn? Choose any.</legend>
        <div>
          {lists?.study_styles.map((one) => (
            <FilterChip
              key={one.code}
              on={styles.includes(one.code)}
              onChange={(on) => void of.change({ study_styles: toggled(styles, one.code, on) })}
            >
              {one.name}
            </FilterChip>
          ))}
        </div>
      </fieldset>
      <Pills
        legend="How do you like to meet?"
        options={[
          { value: "online", label: "Online" },
          { value: "in_person", label: "In person" },
          { value: "either", label: "Either is fine" },
        ]}
        value={of.shown?.meeting_preference ?? (of.shown ? "either" : undefined)}
        onChange={(next) =>
          void of.change({ meeting_preference: next === "either" ? null : (next as "online") })
        }
      />
      <Refused error={of.error} />
    </div>
  );
}

export function Interests({ of }: { of: About }) {
  const lists = useLists().data;
  const mine = of.shown?.interests ?? [];
  const full = mine.length >= 10;
  return (
    <fieldset className="profile-chips">
      <legend>{full ? "You have chosen ten, which is the most." : "Choose up to ten."}</legend>
      <div>
        {lists?.interests.map((one) => (
          <FilterChip
            key={one.code}
            on={mine.includes(one.code)}
            disabled={full && !mine.includes(one.code)}
            onChange={(on) => void of.change({ interests: toggled(mine, one.code, on) })}
          >
            {one.name}
          </FilterChip>
        ))}
      </div>
      <Refused error={of.error} />
    </fieldset>
  );
}

type Institution = NonNullable<LearnerProfile["institution"]>;
const place = (one: Institution) =>
  [one.city, one.country_code && nameOfCountry(one.country_code)].filter(Boolean).join(", ");
const nameOfCountry = (code: string) =>
  new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;

function InstitutionField({ of }: { of: About }) {
  const lists = useLists().data;
  const [found, setFound] = useState<Institution[]>([]);
  const [adding, setAdding] = useState<{ name: string; city: string; country: string | null }>();
  const { busy, error, run } = useAction();
  const { guest } = useMe();
  const now = of.shown?.institution;
  return (
    <>
      <Combobox
        label="College or university"
        optional
        hint="People enter this themselves. Nobody checks it."
        placeholder="Search by name or city"
        value={now ? { value: now.id, label: now.name, hint: place(now) } : null}
        search={async (words, signal) => {
          const { items } = await get<{ items: Institution[] }>(
            `/institutions?query=${encodeURIComponent(words)}`,
            signal,
          );
          setFound(items);
          return items.map((one) => ({ value: one.id, label: one.name, hint: place(one) }));
        }}
        onChange={(next) =>
          void of.change({ institution: found.find((one) => one.id === next?.value) ?? null })
        }
        create={
          guest
            ? undefined // The list is shared with everyone, so a guest cannot add to it.
            : {
                label: (words) => `Add “${words}”`,
                act: (name) =>
                  setAdding({
                    name,
                    city: of.shown?.city ?? "",
                    country: of.shown?.country_code ?? null,
                  }),
              }
        }
      />
      {adding && (
        <div className="profile-adding" role="group" aria-label="Add a college or university">
          <TextField
            label="Its full name"
            value={adding.name}
            maxLength={160}
            autoFocus
            onChange={(event) => setAdding({ ...adding, name: event.target.value })}
          />
          <TextField
            label="Its city"
            optional
            value={adding.city}
            maxLength={80}
            onChange={(event) => setAdding({ ...adding, city: event.target.value })}
          />
          <Combobox
            label="Its country"
            options={options(lists?.countries)}
            value={chosen(lists?.countries, adding.country)}
            onChange={(next) => setAdding({ ...adding, country: next?.value ?? null })}
          />
          <p className="soft">Everyone on Peerloom can then find it in the list.</p>
          <Refused error={error} />
          <div>
            <Button
              busy={busy}
              disabled={!adding.country || adding.name.trim().length < 3}
              onClick={() =>
                void run(async () => {
                  const institution = await post<Institution>("/institutions", {
                    name: adding.name.trim(),
                    city: adding.city.trim() || null,
                    country_code: adding.country,
                  });
                  if (await of.change({ institution })) setAdding(undefined);
                })
              }
            >
              Add it
            </Button>
            <Button look="text" onClick={() => setAdding(undefined)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function CityField({ of }: { of: About }) {
  const now = of.shown?.city ?? "";
  const save = (form: HTMLFormElement) => {
    const city = String(new FormData(form).get("city")).trim() || null;
    if (city !== (of.shown?.city ?? null)) void of.change({ city });
  };
  return (
    <form
      key={now}
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        save(event.currentTarget);
      }}
      onBlur={(event) => save(event.currentTarget)}
    >
      <TextField
        name="city"
        label="City"
        optional
        maxLength={80}
        defaultValue={now}
        autoComplete="address-level2"
      />
    </form>
  );
}

export function Studies({ of }: { of: About }) {
  const lists = useLists().data;
  return (
    <div className="profile-fields is-two">
      <Combobox
        label="Department"
        optional
        placeholder="Choose a department"
        options={options(lists?.departments)}
        value={chosen(lists?.departments, of.shown?.department)}
        onChange={(next) => void of.change({ department: next?.value ?? null })}
      />
      <Select
        label="Semester"
        optional
        empty="Not said"
        value={of.shown?.semester ?? ""}
        options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `${i + 1}` }))}
        onChange={(event) => void of.change({ semester: Number(event.target.value) || null })}
      />
      <div className="is-all">
        <InstitutionField of={of} />
      </div>
      <CityField of={of} />
      <Combobox
        label="Country"
        optional
        placeholder="Choose a country"
        options={options(lists?.countries)}
        value={chosen(lists?.countries, of.shown?.country_code)}
        onChange={(next) => void of.change({ country_code: next?.value ?? null })}
      />
      <div className="is-all">
        <Refused error={of.error} />
      </div>
    </div>
  );
}

export const drawingName = (key: string) => `Drawing ${Number(key.split("-")[1])}`;

/** Initials come first and are the largest. No drawing is ever suggested. */
export function PortraitChoice({ of }: { of: About }) {
  const { user } = useMe();
  const lists = useLists().data;
  const now = of.shown?.portrait ?? null;
  const tile = (key: string | null, label: string, more?: ReactNode) => (
    <label key={label} className={key ? undefined : "is-initials"} title={label}>
      <input
        type="radio"
        name="portrait"
        aria-label={label}
        checked={now === key}
        onChange={() => void of.change({ portrait: key })}
      />
      <Portrait of={{ display_name: user.display_name, portrait: key }} size="fill" />
      {more}
    </label>
  );
  return (
    <>
      <fieldset className="profile-portraits">
        <legend className="unseen">Your portrait</legend>
        {tile(null, "Your initials", <span aria-hidden="true">Your initials</span>)}
        <div>{lists?.portraits.map((key) => tile(key, drawingName(key)))}</div>
      </fieldset>
      <Refused error={of.error} />
    </>
  );
}

export function Visibility({ of }: { of: About }) {
  return (
    <Switch
      label="Members of my communities can see my studies, place, languages and interests"
      hint="Your name, portrait and skills are always visible to them. Your free time and your goals never are."
      checked={of.shown?.show_in_communities}
      onChange={(on) => void of.change({ show_in_communities: on })}
    />
  );
}

/** "Computer science, semester 3" and so on. Only what was entered. */
export function useFacts(about: LearnerProfile | undefined) {
  const lists = useLists().data;
  if (!about) return { studies: "", place: "", languages: "", interests: "", styles: "" };
  const words = (...parts: (string | false | null | undefined)[]) =>
    parts.filter(Boolean).join(", ");
  return {
    studies: words(
      about.department &&
        (about.department === "other" ? "Another department" : nameIn(lists?.departments, about.department)),
      about.semester != null && `semester ${about.semester}`,
    ),
    place: words(about.city, about.country_code && nameOfCountry(about.country_code)),
    languages: about.languages
      .map((one) => `${languageName(one.code)} (${one.comfort})`)
      .join(", "),
    interests: about.interests.map((code) => nameIn(lists?.interests, code)).join(", "),
    styles: about.study_styles.map((code) => nameIn(lists?.study_styles, code)).join(", "),
  };
}

export const partnerName = (kind: Relationship) => RELATIONSHIPS[kind].name;
