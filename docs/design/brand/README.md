# Brand and design system

**Status:** provisional (D67). **Update when:** a colour, typeface, thread or rule changes. The values are in `frontend/src/styles/base.css`.

## Idea

On a loom, one set of threads runs down and another runs across. Peerloom has two sets as well: what people teach, and what people want. Where they cross, someone can help. Everything visual follows from that, and nothing is a picture of cloth.

**Character:** approachable, precise and calm. It states facts, and lets people decide.

**Mark:** two threads over two, in saffron and petrol, crossing in turn. The name is set in Podkova beside it. Below 860 pixels the mark stands alone inside a space.

## Colour

| Name | Value | Means | Contrast on the ground |
| --- | --- | --- | --- |
| Ground | `#edf1f0` | The page | |
| Cloth | `#ffffff` | What to act on now | |
| Ink | `#14213d` | Text, and the main button | 14.0 to 1 |
| Soft ink | `#47536e` | Supporting text | 6.8 to 1 |
| Saffron | `#ef9a2d` | Offered. Areas only, with ink on it, because it is too light for text or lines. | 2.0 to 1 |
| Saffron ink | `#7a4300` | Text about what is offered | 7.0 to 1 |
| Petrol | `#1f7287` | Wanted | 4.8 to 1 |
| Madder | `#ab2546` | Something ends or is lost. Never decoration. | 6.0 to 1 |

A colour never carries a meaning alone. The word is always there.

## Threads

| Thread | Means |
| --- | --- |
| Dotted | Suggested |
| Dashed | Asked |
| Solid | Agreed |
| Woven from both colours | Took place |
| Dash and dot, lighter | Waiting for people to say, or never settled |
| Cut, in madder | Cancelled, declined or withdrawn |

The shape differs, so they can be told apart without colour.

## Type

| Use | Typeface | Why |
| --- | --- | --- |
| Headings | Podkova | A sturdy slab with some warmth |
| Everything else, and numbers | Atkinson Hyperlegible Next | Made by the Braille Institute so that similar letters and numbers stay distinct. Times and codes matter here. |

Both are bundled, under the SIL Open Font License. Body text is 16 pixels, and nothing that must be read is below 14, except the labels inside the drawn loom and the bar on a phone.

## People and spaces

Each has a woven swatch, worked out from its identifier. It helps recognition, and says nothing about the person. "Former member" has a dashed outline instead (D68).

## Layout

- Rows with thin dividers. A white panel only for the one thing to act on.
- Corners of 4 and 6 pixels. A shadow only for what floats above the page.
- One main button in view. The first suggestion has it, and the others are quiet.
- At 860 pixels the side navigation becomes a bar with four places and a menu.
- Fields and buttons are at least 44 pixels high.

## Motion

- The loom on the first page is drawn once, in under a second. Nothing else moves without an action.
- Presses, dialogs and messages move for 140 to 240 milliseconds, to show what changed.
- With reduced motion, nothing moves and nothing is missing.

## Words

- Name the action: "Ask Ben to teach me Figma", and then "Request sent".
- Levels are always "by their own account". A related skill is always labelled.
- An empty place says what to do next. An error says what happened, and keeps what was typed.
- Never a score, and never "unreliable" or "inactive".
