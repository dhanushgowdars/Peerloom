# Building a screen

Look at `/kit/` first: every part in every state. Change only your own folder in `src/screens/`. What you need in a shared part goes to the coordinator.

| Folder | What is there |
| --- | --- |
| `src/screens/<name>/` | One screen: `index.tsx` with the default export, its css, its own parts |
| `src/ui/` | The parts. Import from `"../../ui"` |
| `src/lib/` | `api` (post, put, patch, remove), `data` (reading), `action` (changing), `time`, `names` |
| `src/app/` | Addresses (`routes`), who is signed in (`session`), the community (`space`), the bar (`shell`) |
| `src/styles/tokens.css` | Colour, type, space, corners, motion. Never write a colour or a font size by hand |
| `src/types.ts`, `contracts.ts` | What the API answers |
| `src/old/` | The earlier screens. Yours still shows one; replace it. The last worker deletes the folder |

## A screen

```tsx
import { useLinks, useSpace } from "../../app/space";
import { useData } from "../../lib/data";
import type { Goal } from "../../types";
import { EmptyState, LinkButton, PageHead, Show } from "../../ui";
import "./goals.css"; // every class begins with the name of the screen: .goals-list

export default function Goals() {
  const space = useSpace(); // id, name, api, isPair, isOrganiser, ended, partner
  const links = useLinks(); // links.session(id), links.discover({ skill })
  const goals = useData<{ items: Goal[] }>(`${space.api}/me/goals`);
  return (
    <>
      <PageHead title="My goals">Only you see them.</PageHead>
      <Show of={goals}>
        {({ items }) => items.length ? <List items={items} /> : (
          <EmptyState title="No goals yet" action={<LinkButton href={links.profile}>Add a goal</LinkButton>} />
        )}
      </Show>
    </>
  );
}
```

- **Reading:** `useData(path)`, or null for nothing. It is read again after each successful change, so do not copy answers into state. `useAll` reads every page of a list.
- **Changing:** `const { busy, error, run } = useAction()`, then
  `if (await run(() => post(path, body))) say("Request sent.")`, and `<Refused error={error} />`.
- **The address keeps** filters, views and who is chosen: `useRoute().query` and `setQuery({ view })`.
- `useSpace()` needs a community. Discover, Resources, Progress and Settings also open without one: use `useSpaces().space`, which can be null. In a pair, hide what only a community has.
- A page has one `h1`. The shell sets the title, scrolls up and moves the focus.

## The parts

- Press: `<Button busy={busy} onClick={…}>Send</Button>`, `<LinkButton href look="soft">`, `<IconButton icon="edit" label="Edit" />`
- Forms: `<Form action={save} done="Saved."><TextField name="city" label="City" optional /><SubmitButton>Save</SubmitButton></Form>`. Fields have the names of the API, so a refusal lands at its field. Also `PasswordField TextArea Select Checkbox Switch RadioCards`
- Long lists: `<Combobox label options value onChange />`, with `search` for the server and `create` for a new entry. `MultiCombobox` for several
- Choose: `<Segmented label value onChange options />` for views, `Tabs` for parts, `FilterChip`, `Stepper`
- Over the page: `<Dialog open onClose title footer>`, `Sheet` (from the side; from below on phones), `<ConfirmDialog title body confirm act open={(start) => …} />`, `Popover`, `Menu`, `Tooltip` (never for what is needed), `say("Removed.", { undo })`
- People: `<PersonChip of={person} text="Teaches Figma" href />`, `Portrait`, `Crowd`, `<Exchange other me learns gives />`, `Place`
- Skills: `<SkillTag way="learn">Figma</SkillTag>`, `<LevelMeter level={1} target={3} />`, `LevelPath`, `Badge`
- Why: `<Reasons reasons={item.reasons} warnings={item.warnings} name={name} />`. `fitTitle(…)` for the headline
- Time: `<When from to zone />`, `<TimeRange from to zone other={{ name, zone }} />` for two people, `DayBlock`, `StreakDots`, `MonthCalendar`, `WeekGrid`
- Layout: `PageHead`, `Section`, `Panel tone="cobalt"` (one strong one in a view), `Rows` and `Row`, `<DataTable caption rows columns keyOf />`

## What every screen needs

Loading and failed (`Show` does both), nothing yet (`EmptyState` with the next step), refused (`Refused`), busy,
out of date (`changedMeanwhile(error)`: show the new state, let the person decide). Long names, no portrait, 0 and 100 things, 360 pixels.

- **Words:** simple English, sentence case, no capitals for labels. A button says what happens, and the message after it uses the same verb. No percentages, no match scores. Say "they" for an invented person. Levels are what people say of themselves. Never show others' goals, exact free time, XP or streaks.
- **Look:** colours have a meaning, written in `tokens.css`. Space and type before boxes; no rows of equal cards, no gradients. Motion only answers a press.
- **Security rules of the server:** no `<style>`, no `data:` pictures, nothing from other sites. `style={{ }}` in React works. New Radix parts that lock scrolling do not; use ours.

## Run and test

```sh
npm ci --ignore-scripts
# in backend/: python -m app.cli setup, then sample, then uvicorn app.main:create_app --factory --port 8101
PEERLOOM_API=http://127.0.0.1:8101 npx vite --port 5201 --strictPort   # allow this origin in PEERLOOM_ALLOWED_ORIGINS
node tests/shots.mjs S/progress /tmp/shots --full   # five sizes; also finds console errors, axe faults, sideways scrolling
npm run build && npx playwright test --project desktop   # own PEERLOOM_BROWSER_PORT and PEERLOOM_TEST_DATABASE_URL
```

In `shots.mjs`, `S` is the first community. `--as new`, `organiser` or `nobody`; `--url` for another port. **Look at the pictures.**
