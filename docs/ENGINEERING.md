# Engineering notes

The skills that this project demonstrates, the choices behind it and what each one cost, the problems that were hard, and where to look in the code. For the parts themselves, see the [architecture](ARCHITECTURE.md).

**Contents:** [Skills](#skills-and-where-to-see-them) · [Decisions](#decisions-and-what-they-cost) · [Hard problems](#hard-problems) · [How quality is kept](#how-quality-is-kept) · [What comes next](#what-comes-next)

## Skills, and where to see them

| Skill | What was built | Look at |
| --- | --- | --- |
| **Graph-based recommendation** | People, skills and links between skills as a graph. Paths of one or two steps find helpers, exchanges and gaps. | [`backend/engine`](../backend/engine) |
| **Algorithm design and evaluation** | Written rules, fixed before they were measured, compared with three simpler methods and checked by a second implementation | [Recommendation engine](RECOMMENDATION_ENGINE.md), [`backend/benchmark`](../backend/benchmark) |
| **Relational modelling** | Rules that must always hold are constraints: no overlapping bookings, one active seat, history that cannot be edited | [Database design](DATABASE_DESIGN.md), [migrations](../backend/migrations/versions) |
| **Concurrency** | One locking order, idempotency keys, version numbers, retries after a deadlock | [`app/sessions`](../backend/app/sessions), [`tests/test_concurrency.py`](../backend/tests/test_concurrency.py) |
| **API design** | One frozen OpenAPI description. A test fails when the code differs from it, and every route must be in a permission table. | [API](API_CONTRACT.md), [`tests/test_contract.py`](../backend/tests/test_contract.py) |
| **Integration under a small quota** | YouTube search with a shared cache, joined requests, budgets for people and for the day, and a plain answer when it is off | [YouTube](YOUTUBE.md), [`app/videos`](../backend/app/videos) |
| **Security and privacy** | Permissions tested for every route, private copies for guests, chosen names, account-wide blocks, deletion that is searched for afterwards | [Security](SECURITY.md) |
| **Responsive, accessible interface** | An own design system, a graph that is also a table, keyboard use, 360 to 1534 pixels | [`src/ui`](../frontend/src/ui), [screenshots](SCREENSHOTS.md) |
| **Automated testing** | 1,778 backend tests, on a real PostgreSQL wherever data is involved, whole journeys in a browser, generated communities | [Testing](TESTING_STRATEGY.md) |
| **CI/CD and hosting** | Seven CI jobs, one Docker image, a Blueprint for a free server, a daily clean-up. **Live** at <https://peerloom.onrender.com>. | [Workflows](../.github/workflows), [deployment](DEPLOYMENT.md) |
| **Written decisions** | Almost 100 decisions, including those that were replaced | [Decision log](DECISION_LOG.md) |

## Decisions, and what they cost

Codes such as D38 are entries in the [decision log](DECISION_LOG.md).

| Choice | Gained | Given up |
| --- | --- | --- |
| **Written rules instead of a trained model** (D38, D40) | Every suggestion can be explained and repeated. It works for the first member of an empty community, with no data about behaviour. | It does not learn from what people do. The weights are judgement, not measurement. |
| **No score or percentage on screen** (D42) | No false precision about whether two people will get on | People cannot see how close two suggestions were |
| **PostgreSQL and no graph database** | One database holds facts, locks and constraints. A community of 500 is read within the limit of 300 ms, with a small margin: 210 ms for 95 of 100 in the latest run. | The graph is built in memory for every request. A single community of many thousands would need another approach. |
| **One application, not several services** | One transaction covers a booking and its history. One thing to run and deploy. | Parts cannot be scaled on their own |
| **The database has the last word on bookings** | Two people booking at once cannot both succeed, even if the code is wrong | Tied to PostgreSQL, and errors need translating into plain sentences |
| **No background worker** (D55) | Nothing else to run, and what people read is right at every moment | Each read has to ask "has this ended?" |
| **A private copy for each guest** (D80) | Visitors can do everything, and never meet each other's data | Copying a club of 65 people. Up to 200 copies at once. |
| **Learning together is a separate list** (D79) | Two beginners are not compared with an expert by one number | A fixed pattern joins the lists, and that pattern is a judgement too |
| **YouTube's results stand apart** (D87) | Follows its rules, and nobody mistakes an unchecked video for a checked lesson | Two places to look on one page |
| **No discovery of strangers on a public server** (D84, D93) | Nobody is exposed before reports are handled and emails confirmed | Global discovery cannot be tried by real people yet |

## Hard problems

| Problem | What was done |
| --- | --- |
| **Two people accept two sessions at the same time, for the same person.** Checking first is not enough: both checks can pass. | Accounts are locked in one order, and an exclusion constraint in PostgreSQL refuses overlapping times. With the application's own checks removed, the constraint still holds. |
| **Two people book each other in two communities at once**, and each transaction waits for the other. | Accounts are locked by identifier before anything is booked. A deadlock is retried twice, and then reported honestly. |
| **A lost connection makes someone press twice.** | The key of the request is saved first, with the answer. The second request waits, and gets the first answer. |
| **The best helper is suggested to everyone.** | Sessions that are already agreed move a person down. Equal results are ordered differently for each reader, so a tie does not always favour the same person. |
| **A clock change moves a weekly hour.** | Free time is stored as local time with a named zone, and converted for the week in question. |
| **"Not free" can reveal someone's private week.** | "No times in common" and "no times entered" give the same answer (D43). Bookings are checked only when a request is accepted (D54). |
| **YouTube allows 100 searches a day for the whole project.** | Equal searches are kept for a week, and two at the same moment become one. Every person, all guests together and the server have a budget. |
| **Blocking someone could show who is behind a public name.** | An automated review, separate from the work on the code, found it. The first answer limited blocks to one place. The owner then chose safety: a block works everywhere, and says so (D85, D89). |
| **Finding replacements took 342 ms**, because PostgreSQL chose a slow plan for a new table. | Two simpler queries took 74 ms. |
| **A free server sleeps, and still has to delete old data.** | A daily job at GitHub speaks to the database directly. The server is not woken (D96). |
| **Every test was green, and the page was wrong.** Six guests had the same face. | Found by looking. It has a test now, and pictures of every page are part of the work. |

## How quality is kept

- **A second opinion.** A checker that never imports the engine works out each reason again. Paths and exchanges are compared with NetworkX.
- **Mistakes on purpose.** In phases 1 to 4, 88 faults were put into the code to see whether a test notices. 83 were caught at once. Of the other five, two showed that a second protection still held, two led to new tests, and one revealed a real fault.
- **Rules before results.** Weights, seeds and thresholds were committed before the first run of each benchmark. The places where Peerloom is no better are written down beside the others.
- **Failures are kept.** Runs that missed a limit are in the [evidence](evidence/README.md), with the reason.

## What comes next

1. Watch one real class use it. Nothing here proves that people learn more.
2. Confirm email addresses, and find someone who handles reports. Only then can strangers meet on a public server.
3. Try it with a screen reader, on real phones, and in browsers other than Chromium.
4. Read only the part of the graph that a question needs, if a community ever grows far beyond 500 people.
