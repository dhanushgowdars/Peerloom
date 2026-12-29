# Design system

**Status:** built, and waits for the owner to accept it (C38). It follows concept A, "Portraits" (D74). **Update when:** a colour, typeface or rule changes. The values are in [`tokens.css`](../../../frontend/src/styles/tokens.css), and `/kit/` shows every part in every state during development.

The rejected system, "Warp and weft", is in the history of this file and on the branch `design/peerloom-frontend`.

## Idea

Learning together is about people. So people are large, facts sit beside them, and each page has one strong field of colour for the one thing to do now.

**Mark:** two circles that overlap, one blue and one dark. **Character:** warm, direct and plain.

## Colour

| Name | Value | Means |
| --- | --- | --- |
| Paper | `#ffffff` | The page |
| Ink | `#191431` | Text, what you give, and where you are |
| Cobalt | `#2f49f5` | What you can do, and what comes to you |
| Butter | `#ffd84d` | Time that you share, and now |
| Blossom | `#ffccd8` | Someone waits for you |
| Mint | `#c0ebd3` | It is done |
| Sky | `#cfdfff` | No meaning. A ground for people. |
| Danger | `#96111d` | Something ends or is deleted |

A colour never carries a meaning alone. The word or a sign is always there. axe checks the contrast of text on every page.

## Type

Mona Sans for everything, bundled under the SIL Open Font License. Headings are wider and tighter, never in capitals. Text is 16 pixels, second lines are 14.5, and 13 is only for marks and the bar on phones.

## People

A person has one of 24 drawings that they choose, or initials (D82). Nothing is uploaded or suggested. Invented people get drawings by number. Two drawings show religious dress, and a number never hands those out.

## Layout

- Space and type before boxes. No rows of equal cards, no gradients.
- Corners grow with the size of a thing. Only what floats has a shadow.
- Below 960 pixels the main columns stack. Below 720 there is one column and a floating bar.
- Fields and buttons are at least 44 pixels high on phones.

## Connections

The graph groups people around the skill that joins them. Badges mark shared free time and what someone wants from you. Where someone stands has no meaning, and the page says so. **List** and **Table** hold the same facts.

## Motion

Movement answers a press, in under 300 milliseconds. With reduced motion, nothing moves and nothing is missing.

## Words

- Name the action: "Ask Yara", and then "Request sent".
- Levels are always "by their own account". A related skill is always labelled.
- An empty place says what to do next. An error says what happened, and keeps what was typed.
- Never a score, a percentage, or a word such as "unreliable".

## Sources and licences

| Used | For | Licence |
| --- | --- | --- |
| [Radix](https://www.radix-ui.com) parts, the base of shadcn/ui | Dialogs, menus, tabs, switches, tooltips | MIT |
| [cmdk](https://github.com/pacocoursey/cmdk) | Long lists with search | MIT |
| [React DayPicker](https://daypicker.dev) | Month calendar | MIT |
| [Open Peeps](https://www.openpeeps.com) by Pablo Stanley | Portraits | CC0 |
| [Mona Sans](https://github.com/github/mona-sans) | All text | OFL 1.1 |

Written guidance from Anthropic's Frontend Design, Taste Skill, Impeccable and Emil Kowalski's skills was read and followed by hand. No code from React Bits or Origin UI is in the product. Exact versions are in [package.json](../../../frontend/package.json).
