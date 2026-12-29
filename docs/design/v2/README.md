# Second design round: reference board and two concepts

The owner rejected "Warp and weft" on 29 December 2026 (D71): basic, dated and not polished enough. This round starts again with a different visual direction. **The owner chose A on 29 December 2026, with the table and the week of B (D74).** The 22 screens in `frontend/src` keep the old look until the [complete scope](../../COMPLETE_SCOPE.md) is approved.

- [Open the concepts](#open-the-concepts)
- [Reference board](#reference-board)
- [Resources used](#resources-used)
- [The two concepts](#the-two-concepts)
- [Comparison](#comparison)
- [Critique and corrections](#critique-and-corrections)
- [What is real and what is a fixture](#what-is-real-and-what-is-a-fixture)
- [After the choice](#after-the-choice)

## Open the concepts

With the Docker demo from the [main README](../../../README.md), built from the branch `design/peerloom-v2`:

1. Start it as the README describes.
(The two concepts were removed from later branches. Their code stays on the branch `design/peerloom-v2`.)

2. Open <http://localhost:8000/concepts/>. A start page lists both concepts.
3. The black bar at the top switches page and concept. It belongs to the preview, not to the design. Add `?plain` before the `#` to hide it.

If you are not signed in, a signed-in page opens the invented sample club as Asha. Requests, swaps and answers are really sent and saved in the local demo.

## Reference board

Each site was opened in a browser and looked at on 29 December 2026. Nothing was copied. Other companies' pictures are not kept in this repository, so follow the links.

### Products

| Product | What was seen | Taken up | Left out |
| --- | --- | --- | --- |
| [Cal.com](https://cal.com) | Booking in three parts: person, month, times. Duration as a segmented control. The chosen day is a solid block. | A's booking page has the same three parts, with days marked where **both** are free. | Its grey ground and black buttons |
| [ADPList](https://adplist.org) | Tall photos of mentors, facts under the photo, availability on the card | A shows people large and first. Facts sit under the portrait, not in a box. | Counts, ratings and "top mentor" labels |
| [Linear](https://linear.app) | The working product is the hero. Narrow sidebar, thin lines, medium-weight headline aligned left. | B's landing page opens with a working week. Quiet sidebar, one dense main area. | Its near-black colour and its glow |
| [Circle](https://circle.so) | A strip of large portraits under the headline. One strong action colour. | A's crowd at the bottom of the first screen, and one blue for actions | Three equal feature areas with icons |
| [shivammer.me](https://www.shivammer.me) | A framed central column, a dock, and personal detail instead of claims | A's floating bar on phones, and plain personal wording | Dotted ground, serif italics |

### Component and design sources

| Source | What was seen | Result |
| --- | --- | --- |
| [21st.dev](https://21st.dev) | Calendars, avatar groups, date pickers, calm sidebars with counts | The parts chosen there are shadcn/ui parts. See below. |
| [React Bits](https://reactbits.dev) | About 240 moving components | One is used, for the headline of A |
| [Taste Skill](https://www.tasteskill.dev) | Rules against routine layouts | Used for the direction and the critique |
| [Impeccable](https://impeccable.style) | Annotated faults, limits for type and contrast | Used for the critique |
| [Emil Kowalski's skills](https://github.com/emilkowalski/skills) | Easing, duration and press rules | Used for all movement |
| [GSAP](https://gsap.com) | Large playful type with objects | Not used. Two short movements do not need it. |
| [ThreeUI](https://threeui.com) | 3D components, mostly for payment | Not used. 3D would not help anyone choose a person. |
| [MotionSites](https://motionsites.ai) | Moving heroes, mostly for payment | Looked at only |

### What could not be used

| Resource | Limit | To change it |
| --- | --- | --- |
| 21st.dev installer and Canvas | Need an account | The owner signs in and creates a free key. Until then the original shadcn/ui code is read from its public repository. |
| Figma | The connected account has a view-only seat | The owner gives an edit seat. Rendered pages compare better in any case. |
| Installer scripts and hooks of the three skills | They run code that was not reviewed | Not needed. Their written rules were read and followed by hand. |
| Pictures on ThreeUI, MotionSites and parts of Circle | Their picture servers are blocked here | None needed |

## Resources used

| Resource | Used for | Licence |
| --- | --- | --- |
| [React DayPicker](https://daypicker.dev) 10.0.3, the base of the shadcn/ui calendar | A: month calendar | MIT |
| [Radix Toggle Group](https://www.radix-ui.com) 1.2.8, the base of the shadcn/ui toggle group | A and B: views, filters, duration | MIT |
| [Radix Dialog](https://www.radix-ui.com) 1.3.8, the base of the shadcn/ui sheet | B: a person on a phone | MIT |
| [React Bits](https://github.com/DavidHDev/react-bits) Rotating Text, copied into `concepts/reactbits` | A: the skill in the headline | MIT with Commons Clause. It may be used in a product, but not sold as a component. |
| [Motion](https://motion.dev) 15.0.3 | Needed by Rotating Text | MIT |
| [Open Peeps](https://www.openpeeps.com) by Pablo Stanley | A: portraits | CC0 |
| [Notionists](https://heyzoish.gumroad.com/l/notionists) by Zoish | B: portraits | CC0 |
| [DiceBear](https://www.dicebear.com) 9 | Drew both sets once. Not installed in the project. | MIT |
| [Mona Sans](https://github.com/github/mona-sans) | A: all text | OFL 1.1 |
| [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | B: all text | OFL 1.1 |

Packages were installed at exact versions with install scripts turned off. All files are served by Peerloom itself, so the demo still works without a network.

## The two concepts

### A. Portraits

**Led by people.** Daylight, large faces, one strong colour field at a time. It answers "who could help me, and why?"

| Public page | Home |
| --- | --- |
| ![A: public page](screenshots/a-landing-1534.webp) | ![A: home](screenshots/a-home-1534.webp) |

| Find people | Agree a time |
| --- | --- |
| ![A: find people](screenshots/a-find-1534.webp) | ![A: agree a time](screenshots/a-schedule-1534.webp) |

The relationship picture groups teachers by the skill you want. Choose someone, and a line draws the skill that comes to you and, for a possible swap, the one that you give. A clock marks people who are free when you are. "List" shows the same facts as text.

### B. Evenings

**Led by time.** Night colours, one week, everyone side by side. It answers "when could this really happen?"

| Public page | Home |
| --- | --- |
| ![B: public page](screenshots/b-landing-1534.webp) | ![B: home](screenshots/b-home-1534.webp) |

| Find people | Agree a time |
| --- | --- |
| ![B: find people](screenshots/b-find-1534.webp) | ![B: agree a time](screenshots/b-schedule-1534.webp) |

Pink is always you, blue is always the other person, and yellow is always the time you share. Relationships are a comparison table: level, shared free time, what they want from you, and your goal.

### On a phone

| | Public page | Home | Find people | Agree a time |
| --- | --- | --- | --- | --- |
| A | ![A: public page, phone](screenshots/a-landing-390.webp) | ![A: home, phone](screenshots/a-home-390.webp) | ![A: find people, phone](screenshots/a-find-390.webp) | ![A: agree a time, phone](screenshots/a-schedule-390.webp) |
| B | ![B: public page, phone](screenshots/b-landing-390.webp) | ![B: home, phone](screenshots/b-home-390.webp) | ![B: find people, phone](screenshots/b-find-390.webp) | ![B: agree a time, phone](screenshots/b-schedule-390.webp) |

The [screenshots folder](screenshots) also has every page at 1440 × 900.

## Comparison

| | A. Portraits | B. Evenings |
| --- | --- | --- |
| Leads with | People and reasons | Time and comparison |
| Home | Next session and one question, large | The whole week, with a side column |
| Relationships | A picture of who teaches what, with a list | A table with a detail panel |
| Booking | Month, then times | Press a start in the week |
| Navigation | Bar at the top, floating bar on a phone | Sidebar, bar at the bottom on a phone |
| Strongest at | Being remembered, and making a first visit clear | Fast comparison, and busy members |
| Weakest at | Shows fewer people at once. The picture suits about 20 people, then the list is better. | Looks more like a known kind of tool. An empty week says little to a new member. |
| Extra work | Members need a portrait that they choose, or their initial | A light version may be wanted for daytime |

**Recommendation: A, with B's comparison table as its list view.** Peerloom is about people who already share a group, and A says that at first sight. The table is the better tool once someone wants to compare.

## Critique and corrections

Every page was opened at 1534 × 729, 1440 × 900 and 390 × 844, and judged from the picture against the products above. These were the faults that mattered:

| Page | Fault seen | Correction | Rule |
| --- | --- | --- | --- |
| A, public | The skill labels covered the faces, and mouths were cut off | People stand behind the edge of the page. The two chosen people stand up, with labels above them. | Impeccable: hierarchy |
| A, public | Five of seven people on a phone could not be asked about anyone in view | Only people who can be answered by one another are shown | Taste Skill: recompose for phones |
| A, public | It said there is "no ranking". Suggestions do have an order. | The sentence now says only that there is no score and there are no stars | Honest wording |
| A, find | The picture was cut off at 729 pixels high. Lines had sharp corners. | It fits the height, and lines are smooth | Impeccable: craft |
| A, find | A line passed behind "Python" and suggested a link that does not exist | Long lines pass between you and the other skills | Honest picture |
| A, home | After an answer, half of the row stayed empty | The next session takes the whole width | Impeccable: all states |
| A, booking | The button to send was below the first screen | A smaller portrait and a tighter row | Taste Skill: action in view |
| B, public | The table became a stack of single words on a phone | Four columns fit | Taste Skill: recompose for phones |
| B, home | Hours when nothing happens filled the page, and names were cut off | Those hours are folded, and the rest are taller | Impeccable: use of space |
| B, booking | Times were small targets on a phone | Large buttons for each start, below the week | 44-pixel targets |
| B, find | On a phone, the detail was far below the list | It opens over the page and gives the focus back | Emil: from where it was asked for |
| Both | Movement could run on touch, and on every key press | Hover only with a mouse, under 300 ms for controls, none with reduced motion | Emil: duration and frequency |
| A, booking | Screen readers heard a date that did not match the visible number | Each day says its number, and whether both are free | WCAG 2.5.3 |

**Still open, and left for the full build:** a screen for a new member with no suggestions, more than 20 people in A's picture, long names, and the loading and error states of the other 18 screens.

### Checks

| Check | Result |
| --- | --- |
| axe on all eight pages at three sizes | No serious or critical fault |
| Sideways scrolling at three sizes | None |
| Request and swap against the real API, list view, focus on a phone | Passed |
| The 43 browser tests of the 22 screens | Passed |

Run them with `npx playwright test` in `frontend/`. Passing tests do not mean that the design is accepted. The owner decides that by looking.

## What is real and what is a fixture

| Page | Data |
| --- | --- |
| Home, find people, agree a time | Read from the Peerloom API, with its rules for who may see what |
| Public pages | **Fixture:** `frontend/concepts/sample.ts`, copied from the sample club |
| Portraits | **Fixture:** drawn for the invented sample people. The API has no pictures. A real member shows an initial. |
| Navigation | Only the four pages of the concept. The other screens are not linked. |

There are no scores, percentages, testimonials or user numbers.

## After the choice

The [complete scope](../../COMPLETE_SCOPE.md) now holds the plan. This was the outline before the choice.

1. **Foundation:** move the chosen colours, type and controls into `frontend/src`, and settle how members get a portrait.
2. **Main loop:** public page, sign-in, home, find people, person, agree a time, request, session.
3. **The rest:** profile, week, spaces, members, organiser tools, connections, account.
4. **States and phones:** empty, loading, error and cancelled states, and long content.
5. **Verification:** all Phase 5 criteria again, and a new critique of all 22 screens.
6. **Clean up:** remove `frontend/concepts`, the packages that only the other concept needed, and the old fonts.
