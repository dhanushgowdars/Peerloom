# Peerloom

**Someone in your group already knows it.** Peerloom shows who can teach you a skill, or learn it with you. It says why, and helps you agree a time.

[![CI](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/workflows/ci.yml)

![The first page: people with what they want to learn and what they can teach](docs/evidence/complete/screenshots/landing-1440x900.webp)

> **Live demonstration:** not online yet. A free one for guests only is [prepared](docs/DEPLOYMENT.md), and its address will stand here.
>
> **Status:** everything in the [approved scope](docs/COMPLETE_SCOPE.md) is built and tested, and waits for the owner's acceptance. Everyone in the demonstration and in the pictures is invented. See the [current status](docs/HANDOFF.md).

**Contents:** [The problem](#the-problem) · [What it does](#what-it-does) · [Algorithms](#the-algorithms) · [Learning resources](#learning-resources-and-youtube) · [Architecture](#architecture) · [Technical skills](#technical-skills-demonstrated) · [Results](#tests-and-results) · [Try it](#try-it) · [Privacy and limits](#privacy-and-safety)

## The problem

In a class or a club, people often want to learn what someone else there already knows. They do not find out, because nobody lists who knows what, asking feels awkward, and agreeing a time takes many messages. Beginners have it hardest: they have nothing to offer in return, and do not know who else is starting.

Peerloom makes this visible inside a group, and beyond it for those who want that. It suggests a person, says why in facts that can be checked, and takes two people from a first request to a session that both confirm.

This is an assumption that the product was built on. It has not yet been tried in a real class.

## What it does

| | |
| --- | --- |
| **Four ways to learn** | From someone who knows more, in a skill exchange, with someone at your level, or together as two complete beginners |
| **Reasons, not scores** | Levels as people gave them, your goal, shared free time, a common language. There is no match percentage, because nobody can measure how well two people will get on. |
| **Graph and table** | See people and the skills that connect you as a picture, or compare them side by side |
| **Global discovery** | Off until you switch it on. You choose each fact that strangers see. A private space opens only after both agree. |
| **Agree a time** | Ask, accept, decline or suggest another time, also across time zones. Nobody can be booked twice. |
| **Meet and confirm** | A shared agenda, a link for the call, notes, lessons and videos. A session counts when both sides say that it took place. |
| **Recover** | When someone cancels, shows who is affected first, and then other ways to learn the same skill |
| **Resources** | 76 checked lessons, two paths for pairs who start from nothing, and a search of YouTube for any other subject |
| **Progress** | XP, a streak with one day off in each week, achievements, and a board for one community that people join by choice. XP never changes a level or who is suggested. |
| **Communities** | Invite members, roles, and which skills are wanted and not offered |
| **Try as guest** | A private copy of a busy club, made for one visitor and deleted afterwards |

| Discover: the graph | Discover: the table |
| --- | --- |
| ![Two people who are both new to machine learning, and when they are both free](docs/evidence/complete/screenshots/discover-1440x900.webp) | ![The same people compared in a table](docs/evidence/complete/screenshots/discover-table-1440x900.webp) |
| **Resources** | **Sessions** |
| ![A search for bread baking. The results in this picture are invented.](docs/evidence/complete/screenshots/resources-search-1440x900.webp) | ![The week, with agreed and requested sessions](docs/evidence/complete/screenshots/sessions-week-1440x900.webp) |

| Home | Discover | Resources | Progress |
| --- | --- | --- | --- |
| ![Home on a phone](docs/evidence/complete/screenshots/home-390x844.webp) | ![Discover on a phone](docs/evidence/complete/screenshots/discover-390x844.webp) | ![Resources on a phone](docs/evidence/complete/screenshots/resources-390x844.webp) | ![Progress on a phone](docs/evidence/complete/screenshots/progress-390x844.webp) |

[Every page, on a computer and a phone](docs/evidence/complete/README.md#screens)

## The algorithms

People, skills and free time form a graph. An edge says "wants to learn", "can teach" or "is related to". Peerloom reads it with rules that were written down before they were measured. It uses no trained model.

1. **Who is possible.** A helper is at least one level above you in the skill, is open to requests and has room this week. Two people can learn together when both want that and their levels are at most one apart.
2. **Who comes first.** For helpers: how well the skill serves your goal (35), the gap in level (25), shared free time (25) and what you could teach them in return (15). Someone whose week is filling up moves down, so that the same person is not asked by everyone.
3. **Learning together** has its own order without weights: a common language, the same level, a shared goal, then shared time.
4. **One list.** Scores of different kinds are never compared. The two lists are joined in a fixed pattern.
5. **Why.** Every suggestion carries its reasons and its limits. A second program, which shares no code with the first, works out each reason again and compares.

[The rules in full](docs/RECOMMENDATION_ENGINE.md)

## Learning resources and YouTube

- **Checked lessons.** 76 links to free lessons, by skill, level and language. Each was opened, and its title, publisher and language compared. Nobody watched every video to the end. [How they were checked](docs/LEARNING_RESOURCES.md)
- **Search YouTube for any subject** by level, language, videos or playlists. This uses the official YouTube Data API. The results keep YouTube's words and order, stand in their own part of the page, and say that **nobody reviewed them**.
- **Save, finish, share.** Both kinds can be saved, marked as finished, and added to a session for the others in it.
- **One free key for everyone.** YouTube allows a project 100 searches a day. The same search is therefore answered from a cache for a week, two equal searches at one moment become one, and each person, all guests together and the whole server have a daily limit.
- **It works without a key.** Then the checked lessons and a link to a YouTube search remain. [How to set up a key](docs/YOUTUBE_SETUP.md)

> The search was tested with invented answers in the form that Google documents. **It has not been tried with a real key yet.**

## Architecture

```mermaid
flowchart LR
    UI["Interface<br/>React, TypeScript"] -->|"JSON, one description"| API["API<br/>FastAPI"]
    API --> E["Suggestions<br/>plain functions, no database"]
    API --> DB[("PostgreSQL")]
    API -.->|"only if a key is set"| YT["YouTube Data API"]
```

- **Prepared for free hosting.** One Docker image at Render and a database at Neon, with a daily clean-up at GitHub. [Deployment](docs/DEPLOYMENT.md)
- **One application and one database.** The server also sends the interface, so the demonstration works without the internet.
- **Safe when two people act at once.** Double bookings and full sessions are refused by the database itself. [Database design](docs/DATABASE_DESIGN.md)
- **One description of the API.** A test fails when the code and the [OpenAPI file](docs/api/openapi.json) differ, and every route must be in a permission table.
- **The design is about people.** Drawn portraits, clear type and one strong colour on each page. [How it was chosen](docs/design/v2/README.md)

## Technical skills demonstrated

| Skill | Where |
| --- | --- |
| Algorithms on graphs, and evaluating them honestly | [`backend/engine`](backend/engine), [`backend/benchmark`](backend/benchmark) |
| API design, permissions, isolation of private data | [Contract](docs/API_CONTRACT.md), [security](docs/SECURITY.md) |
| Transactions, locks and constraints for simultaneous actions | [Database design](docs/DATABASE_DESIGN.md) |
| Working with an outside service under a small quota | [`backend/app/videos`](backend/app/videos) |
| Time zones and clock changes | [`backend/tests/test_time.py`](backend/tests/test_time.py) |
| An accessible interface with its own design system | [`frontend/src/ui`](frontend/src/ui), [design system](docs/design/brand/README.md) |
| Tests, CI and written decisions | [Testing](docs/TESTING_STRATEGY.md), [decision log](docs/DECISION_LOG.md) |

**Tools:** Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL · TypeScript, React, Vite, Radix · pytest, Playwright, axe, NetworkX (as a second opinion in tests) · Docker, GitHub Actions

## Tests and results

| What | Result |
| --- | --- |
| Rules, permissions, isolation, simultaneous actions, deletion, security | 1,778 backend tests on a real PostgreSQL |
| Whole journeys in a browser, with no network, at 360, 768 and 1280 pixels | 108 browser tests |
| Suggestions, checked by the second program | 1,200 generated groups for helpers, 1,000 for learning together, no wrong reason |
| Load on the busiest tenth of helpers, against a simpler rule | 27% lower with 60 people, 32% lower with 120 |
| First partner for learning together, without a common language | 5.6% with 60 people, against 30.7% for a random allowed partner |
| Suggestions with 500 members | 95 of 100 within 172 ms, on one computer |

All people and groups in these measurements are **synthetic**. They show that the rules do what they say, and nothing about real learning. The benchmark also shows where Peerloom is **no better**: a rule that always asks the least busy person spreads the load better, and small groups gain less. [All results](docs/evidence/phase-2/README.md), [the latest evidence](docs/evidence/complete/README.md)

## Try it

You need [Docker](https://www.docker.com/products/docker-desktop/) and Git. No account, key or other service is needed. On Windows, start Docker Desktop first, and use PowerShell.

```bash
git clone https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom
```

```bash
cd peerloom/backend
```

```bash
docker compose up --build --wait
```

Open <http://localhost:8000>, and press **Try as guest**. The [demonstration](docs/DEMO.md) takes about five minutes, and says what to do if it does not start. To develop, see the [backend](backend/README.md) and the [interface](frontend/README.md).

## Privacy and safety

- Communities are private. Nobody outside can find their members.
- In global discovery people see only a name that you choose and the facts that you switch on. A private space keeps that name. Your email and account name are never shown there.
- A block works for the whole account: no suggestions, no contact and no requests, everywhere.
- Languages are only what you enter. They are never guessed from a name or a country.
- Deleting an account removes everything personal. Past sessions stay for the others, with "Former member".
- What is kept, and for how long, is on the page **Privacy**, for visitors too.
- Words that you search for on YouTube go to YouTube, and so do requests for its pictures.

[Threats and controls](docs/SECURITY.md)

## Limits

- **Strangers can meet only in demonstrations.** A public server refuses it until email is confirmed, someone handles reports, and there is advice on younger users. The public demonstration has no accounts at all.
- No email. Nobody is told outside the application, and a forgotten password is set by whoever runs the server.
- Levels are what people say about themselves.
- Tested in Chromium only, and not with a screen reader, on Windows or in a real deployment.
- Nobody has used it in a real class or club yet, so its value there is not known.

## The original

Peerloom began as SkillSync, a two-day prototype. It is [described separately](docs/ORIGINAL_PROTOTYPE.md) and kept unchanged in `skill-sync/`.

## Author

Dhanush R S
GitHub: https://github.com/dhanushgowdars
