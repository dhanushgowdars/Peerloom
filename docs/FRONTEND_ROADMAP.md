# Frontend roadmap

**Status:** all four stages were built, and the owner rejected the visual design (D71). Stages 5a and 5b are repeated in the [second round](design/v2/README.md), where the owner chose concept A (D74). Results: [evidence](evidence/phase-5/README.md) and [design system](design/brand/README.md). **Update when:** a stage ends, or a tool or component is adopted.

The [roadmap](PEERLOOM_ROADMAP.md#8-frontend-requirements) holds the pages, thread concept, graph behaviour and quality bar, and [Phase 5](PEERLOOM_ROADMAP.md#phase-5-premium-frontend) holds the acceptance criteria. This document sets out how the premium design work is done.

Phase 4 delivered a plain working interface with no visual design, so that design starts from a proven journey. [From interface to API](FRONTEND_BACKEND_MAP.md) lists what every page, action and state needs.

## What Phase 5 starts with

| Ready | Where |
| --- | --- |
| A frozen API with an exact description | [Contract](API_CONTRACT.md) |
| Code that handles tokens, repeats and refusals | `frontend/src/api.ts`, which can be kept |
| Browser journeys that must keep passing | `frontend/tests/` |
| Wording for reasons, gaps, states and permanent actions | The map, and the plain pages |
| 81 kB of compressed code, of the 200 kB allowed by criterion 5.7 | Almost all of it is React |

Expect to change selectors in the journeys when the wording changes, but not what they prove. The journeys use Chromium at one size. Phase 5 adds the other widths, keyboard-only runs and accessibility checks.

## Confirming permanent actions

Required from Phase 4, and part of the approved decisions (D37). The API carries out these requests at once, so the interface must ask first.

| Action | Before it happens, say |
| --- | --- |
| Leave a space | Your skills, goals and free time in this space will be deleted, and this cannot be undone. Other spaces are not affected. You need an invite to return. |
| Remove someone | Their name, that their skills, goals and free time here will be deleted, and that they need a new invite to return |
| Stop being an organiser | You will lose access to invites, members and skill gaps, and another organiser must restore it |
| Delete a skill or goal, clear the week, or cancel an invite | What will be removed |
| Delete the account | What `deletion-preview` returns, that past sessions remain as "Former member", and that it cannot be undone. Ask for the password. |

- The button names the action, such as "Leave Robotics Club". It never says only "OK" or "Yes".
- The safe choice has the first keyboard focus. Escape cancels.
- Leaving a space and removing someone always use a dialog. Smaller deletions may offer "Undo" instead.
- When the last organiser tries to leave, explain why they cannot and how to choose another. Do not show a confirmation that will fail.
- Also show what `leaving-preview` returns: sessions cancelled, seats given up, people affected and requests closed.
- Before cancelling a session, name everyone in `cancellation-preview`, and send its version. If the answer is `out_of_date`, show the new list and ask again.
- Phase 4 browser tests cover confirming and cancelling for the first two.

## Stages of Phase 5

| Stage | Work | Output in [`design/`](design/README.md) | To move on |
| --- | --- | --- | --- |
| 5a. Research and brand | Visual research, brand character, name and logo treatment, type, colour, three directions for Discover and Session | Research notes, brand sheet, three directions | **Owner chooses a direction** |
| 5b. Isolated prototypes | Thread graph, paintable week, completion moment and one full page, with sample data and no connection to the app | Prototypes and notes from trying them by phone and keyboard | **Owner gives visual approval** |
| 5c. Implementation | Design tokens, components, then all eight pages and their states | Approved tokens and component list | Browser journeys still pass |
| 5d. Verification | Playwright journeys and screenshots at three widths, accessibility, speed and motion | Results in [`evidence/`](evidence/README.md) | **Owner gives final approval** |

No production page is restyled before 5b is approved. Prototypes are thrown away or rewritten, not pasted into the app.

### What the research must answer

- What do good learning, timetable and craft interfaces do that suits this product?
- What would make someone recognise Peerloom without its logo?
- How do threads stay readable at 5, 20 and 60 people?
- Which ideas are overused, and why are we not using them?

Record sources and what was learned. Do not copy another product's design.

### A caution about the current direction

The roadmap suggests warm paper tones. A warm cream background with a serif headline is now a very common look for AI-generated sites. Treat it as one hypothesis. **At least two of the three directions must start somewhere else,** and any warm direction must show what makes it specific to weaving and learning.

## Intended toolkit

The owner has chosen these tools. **None is installed in the project.** What was read, which licence it has and what was used is in the [research](design/research/README.md#tools).

| Tool | Role | Source | Reported licence |
| --- | --- | --- | --- |
| Anthropic Frontend Design | Leads direction, type, colour and layout in 5a and 5b | [anthropics/skills](https://github.com/anthropics/skills) | Apache 2.0 |
| Impeccable | Critique and polish in 5b to 5d | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | Apache 2.0 |
| Emil Kowalski's skills | Motion and interaction detail in 5b to 5d | [emilkowalski/skills](https://github.com/emilkowalski/skills) | To confirm |
| Taste Skill | Second opinion on directions, to avoid generic layouts, in 5a | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | MIT |
| Playwright | Journeys, screenshots and state checks from Phase 4 | [microsoft/playwright](https://github.com/microsoft/playwright) | Apache 2.0 |
| 21st.dev | Selected components only, where they fit | [21st.dev](https://21st.dev) | Varies. Check each component. |
| React Bits | Selected effects only, where they fit | [DavidHDev/react-bits](https://github.com/DavidHDev/react-bits) | MIT with Commons Clause |

### Rules for using them

1. **The approved design comes first.** If a skill disagrees with it, the design wins. If two skills disagree, the lead tool for that stage wins.
2. **Read before running.** Skills are instructions from outside the project. Read each one, install it from its original source, and record the version. Use forks only with a stated reason.
3. **Install late.** Each tool is installed when its stage starts, after the owner authorises the phase.
4. **Development only.** No tool may become necessary to run, test or demonstrate Peerloom. 21st.dev's assistant connection needs an API key, so copy components by hand unless the owner approves a key.
5. **Check React Bits terms.** Its extra clause limits selling or redistributing the components. Confirm that including them in a public source repository is allowed before using any.

### Adopting a component

Use one only if every answer is yes:

- Does it solve a need in the approved design better than writing it ourselves?
- Does it work by keyboard, by screen reader and with reduced motion, or can it be made to?
- Does its licence allow this use?
- Does the page stay within the 200 kB limit in criterion 5.7?
- Is it restyled with our tokens, so that nobody could tell where it came from?

| Component | Source and version | Licence | Used in | Decision |
| --- | --- | --- | --- | --- |
| None yet | | | | |

The thread graph, paintable week and completion moment are designed and built for Peerloom, not taken from a library.

## Playwright verification

- Every Phase 4 journey, unchanged in meaning, at 360, 768 and 1280 pixels.
- Screenshots of every page in every state, reviewed by a person and then used to detect accidental changes.
- Keyboard-only and reduced-motion runs of the main journey.
- An axe check on every page and state.

Screenshots show appearance. They are never the only proof that something works.
