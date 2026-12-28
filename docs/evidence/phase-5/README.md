# Phase 5 evidence

**Code tested:** `1617628b52b4952e3e149332821f40277603175d`, on 28 December 2026. **Baseline:** `272241b3552246dd0ff257e7c3f7e68f47c2a80f`, the head of pull request 5.
**Where:** a cloud computer with Linux, 4 processors of an Intel Xeon at 2.30 GHz and no graphics card, PostgreSQL 16, Chromium. CI repeats the tests, and its results are on the pull request.

Provisional (D66). Everyone here is invented. This says nothing about whether real people learn more, or like the design.

## Results

| Check | Result |
| --- | --- |
| Backend tests | 1,142 passed. No file in `backend/`, `skill-sync/`, `docs/api/` or `.github/` differs from the baseline. |
| Benchmark, both runs repeated | Exactly the committed results |
| Browser journeys with no network, at 360, 768 and 1280 pixels | 10 passed at each width |
| Browser checks for this phase, with no network | 13 passed |
| Types and build | Passed. 80 kB of compressed code for the first page, and 23 kB more after sign-in. |

**A correction.** The evidence for Phase 4 says 1,168 backend tests. Its CI ran 26 of them in two jobs, and they were counted twice. There are 1,142, then and now.

The parts ran at the same time on separate databases. After the last full run, one commit fixed the link to the list of spaces. The journeys that it touches were run again here, and CI ran everything.

## Acceptance criteria

| ID | Result | Evidence |
| --- | --- | --- |
| 5.1 | Passed | "loading, failure and recovery" delays and breaks the reading of seven pages, then recovers each. Forms keep what was typed. Empty and cancelled states are in the journeys and the state test. |
| 5.2 | Passed | All 10 journeys at the three widths. Each measures sideways scrolling whenever a page is opened. |
| 5.3 | Passed | From painting free time to a completed session, with the list of connections, and only keys. One date is set by script, because the keys of a date field belong to the browser. |
| 5.4 | Passed | axe finds no serious or critical fault on any page, at five sizes, or in any state of a request or session. It finds only part of all possible faults. |
| 5.5 | Passed | axe checks the contrast of text. The [threads](../../design/brand/README.md#threads) differ in shape. |
| 5.6 | Passed | 95% of 182 frames took under 16.7 ms while a graph of 60 people was moved |
| 5.7 | Passed | Lighthouse 13.9.1, phone settings, three runs: largest text after 0.9 s each time, and 80 kB of compressed code. It was 3.0 s before the fix below. |
| 5.8 | Passed | With reduced motion no animation runs, and the text and graph are identical |

Also checked at 1534 × 729, 1366 × 768, 1440 × 900, 390 × 844 and 360 × 800, as the owner asked.

## Faults found by looking and testing

| Found by | Fault | Now |
| --- | --- | --- |
| A picture | Right after signing in, someone with one space could not reach the list of spaces | Fixed, with a test |
| A picture | Earlier requests were squeezed into a column 36 pixels wide on phones | Fixed |
| A picture | The list of connections said "asked, someone" when the skill was not in the view | Fixed |
| The test with long texts | A long goal or name widened four pages | Fixed |
| Lighthouse | The first page waited for the server and loaded styles that it does not use | Fixed: 0.9 s instead of 3.0 |
| axe | Links with a count had a name that did not contain their visible text | Fixed |
| Pictures | Zoom buttons covered a person on phones, dialogs listed zeros, and words broke inside the loom | Fixed |

### Observed in the backend, and not changed

- The server sends files without compression or long-term caching: 329 kB for the first page. A deployment should put a server in front that adds both.
- An address with an invalid identifier is refused as invalid input, not as something that does not exist. The interface explains it in its own words.

## Every feature of the plain interface

| Feature | Where it is now | Shown by |
| --- | --- | --- |
| Register, sign in, enter the sample | First page, and its own pages | Journeys 4.1 and "sample" |
| Create or join a space, also by link | Your spaces | Journey 4.1, "a link with an invite" |
| Counts of what is waiting | Home, and beside each link | Journeys 4.1 and "14-day deadline" |
| Skills, levels, goals, weekly limit | My skills and time | Journeys 4.1 and 4.2 |
| Free time as exact times | My skills and time, and now also painted | Journey 4.1, "the week" |
| Suggestions, reasons, gaps, related skills | Find people | Journeys 4.1 and "no teacher" |
| Ask, swap, take a free seat | Find people, and a person's page | Journeys 4.1, 4.2 and "open seat" |
| Three views of connections, chain, what if | Connections, as a picture or a list | Journey 4.1, keyboard test |
| Accept, decline, another time, withdraw | Requests, and Home for the first | Journeys 4.1 and "another time" |
| Plan, link, seats, cancel with a preview | A session | Journeys 4.1 and 4.2 |
| Replacements, and half of a swap | A session | Journey 4.2 |
| Say what happened, private note, own level | A session | Journeys 4.1 and "14-day deadline" |
| 14-day deadline, never settled (D61) | Sessions, and a session | Journey "14-day deadline" |
| Members, leaving | People | Journey "leaving" |
| Roles and removal | A person's page, for organisers | Journeys "leaving" and "deleting" |
| Invites, gaps, unanswered counts, skills, name | Organise | Journeys 4.2 and "leaving" |
| Name, password, email, other devices, deletion (D63) | Account | Journeys "password" and "deleting" |
| Former member | Everywhere a name stood | Journey "deleting" |

Nothing was removed.

## Screens

At 1440 and 390 pixels, from the real application, with activity made through its API.

| Page | | |
| --- | --- | --- |
| First page | [Computer](screenshots/01-landing-desktop.webp) | [Phone](screenshots/01-landing-phone.webp) |
| How it works | [Computer](screenshots/02-how-desktop.webp) | [Phone](screenshots/02-how-phone.webp) |
| Sign in | [Computer](screenshots/03-sign-in-desktop.webp) | [Phone](screenshots/03-sign-in-phone.webp) |
| Create an account | [Computer](screenshots/04-register-desktop.webp) | [Phone](screenshots/04-register-phone.webp) |
| Your spaces | [Computer](screenshots/17-spaces-desktop.webp) | [Phone](screenshots/17-spaces-phone.webp) |
| Home, with something to answer | [Computer](screenshots/05-home-desktop.webp) | [Phone](screenshots/05-home-phone.webp) |
| Find people | [Computer](screenshots/06-find-desktop.webp) | [Phone](screenshots/06-find-phone.webp) |
| Asking for a time | [Computer](screenshots/07-ask-desktop.webp) | [Phone](screenshots/07-ask-phone.webp) |
| A person | [Computer](screenshots/16-person-desktop.webp) | [Phone](screenshots/16-person-phone.webp) |
| Connections, as first shown | [Computer](screenshots/08-connections-desktop.webp) | [Phone](screenshots/08-connections-phone.webp) |
| Connections, the other view | [Computer](screenshots/09-connections-other-desktop.webp) | [Phone](screenshots/09-connections-other-phone.webp) |
| Sessions that took place | [Computer](screenshots/10-connections-done-desktop.webp) | [Phone](screenshots/10-connections-done-phone.webp) |
| Requests | [Computer](screenshots/11-requests-desktop.webp) | [Phone](screenshots/11-requests-phone.webp) |
| Sessions | [Computer](screenshots/12-sessions-desktop.webp) | [Phone](screenshots/12-sessions-phone.webp) |
| A session, waiting for an answer | [Computer](screenshots/13-session-desktop.webp) | [Phone](screenshots/13-session-phone.webp) |
| My skills and time | [Computer](screenshots/14-profile-desktop.webp) | [Phone](screenshots/14-profile-phone.webp) |
| People | [Computer](screenshots/15-people-desktop.webp) | [Phone](screenshots/15-people-phone.webp) |
| Organise | [Computer](screenshots/19-organise-desktop.webp) | [Phone](screenshots/19-organise-phone.webp) |
| A question before removing someone | [Computer](screenshots/20-dialog-desktop.webp) | [Phone](screenshots/20-dialog-phone.webp) |
| An address that leads nowhere | [Computer](screenshots/21-error-desktop.webp) | [Phone](screenshots/21-error-phone.webp) |
| Account, in the sample | [Computer](screenshots/18-account-desktop.webp) | [Phone](screenshots/18-account-phone.webp) |
| The menu | Only on phones | [Phone](screenshots/22-menu-phone.webp) |

The [two directions](../../design/directions/README.md) that came first are kept as well.

## Limits

- 4.5 and 4.6 are still open, and the owner has not approved the design.
- Tested in Chromium only. Not tested: Firefox, Safari, Windows, a real phone, or a person using a screen reader.
- The frame rate was measured without a graphics card, with one answer made larger to reach 60 people.
- The speed is a laboratory measurement on the same computer as the server.

## Repeat it

The commands are in the [interface instructions](../../../frontend/README.md#check). For the speed, with the application running:

```bash
npx lighthouse@13.9.1 http://localhost:8000 --only-categories=performance
```
