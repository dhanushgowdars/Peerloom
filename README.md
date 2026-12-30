<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
  <img src="docs/images/logo-light.png" alt="Peerloom" width="300">
</picture>

### Someone in your group already knows it.

Find who can teach you a skill, or learn it with you. See why you fit. Agree on a time.

[![CI](https://github.com/dhanushgowdars/Peerloom/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dhanushgowdars/Peerloom/actions/workflows/ci.yml)

**Python · FastAPI · PostgreSQL · React · TypeScript · Playwright · Docker**

### [Open the live demonstration](https://peerloom.onrender.com)

For guests, without an account. The free server sleeps when nobody visits, so the first page can take a minute.

[Run it in a few minutes](#try-it) · [Five-minute tour](docs/DEMO.md) · [All screenshots](docs/SCREENSHOTS.md) · [Engineering notes](docs/ENGINEERING.md)

</div>

![The first page of Peerloom: seven people, and who among them could teach Figma](docs/evidence/complete/screenshots/landing-1440x900.webp)

Peerloom is a complete web application for peer learning: a React interface, a FastAPI service, a graph-based recommendation engine and PostgreSQL. Everyone in the pictures and in the demonstration is invented.

**Contents**

- [The problem](#the-problem) · [What it does](#what-it-does) · [On a phone](#on-a-phone) · [Privacy and safety](#privacy-and-safety)
- [How matching works](#how-matching-works) · [Architecture](#architecture) · [Decisions](#decisions-and-trade-offs) · [Hard problems](#hard-problems)
- [Results](#tests-and-results) · [Skills demonstrated](#technical-skills-demonstrated)
- [Try it](#try-it) · [Deployment](#deployment) · [Limits](#limits) · [Documentation](#documentation)

## The problem

In a class, a club or a team, people want to learn what someone else there already knows. They rarely find out:

- **Nobody can see who knows what**, so people ask the same one or two friends.
- **Asking feels awkward** when it is not clear why this person, and what they would get out of it.
- **Agreeing on a time** takes many messages, more so across time zones.
- **Beginners have it hardest.** They have nothing to offer in return, and do not know who else is starting.

| Who | What Peerloom gives them |
| --- | --- |
| **Someone who wants to learn** | A person who fits, the reasons, and a time when both are free |
| **A complete beginner** | Another beginner to start with, and a shared path for two |
| **Someone who can help** | Requests they can answer, a weekly limit, and often a skill in return |
| **Whoever runs the class or club** | Which skills are wanted and nobody offers, without naming anyone |

This is what it was designed for. It has not been tried in a real class yet.

## What it does

### Find someone, and see why

People are grouped by the skill that connects you. Each suggestion comes with facts that you can check: levels, your goal, shared free time, a common language. There is **no match percentage**, because nobody can measure how well two people will get on.

![Discover: Yara, Farah and Bao are also learning machine learning, Isha and Tomas could teach it, and the reasons are beside the graph](docs/evidence/complete/screenshots/discover-1440x900.webp)

| The same people as a table | One person, with the reasons |
| --- | --- |
| [![A table compares five people by skill, level, shared time and language](docs/evidence/complete/screenshots/discover-table-1440x900.webp)](docs/evidence/complete/screenshots/discover-table-1440x900.webp) | [![The page of Carlos: teaches SQL, is free at the same time, and wants Python](docs/evidence/complete/screenshots/person-1440x900.webp)](docs/evidence/complete/screenshots/person-1440x900.webp) |

### Four ways to learn

| | |
| --- | --- |
| **With a mentor** | Someone at least one level above you, who is open to requests and has room this week |
| **Skill exchange** | You teach Python, the other teaches SQL. Both halves are agreed, or neither. |
| **With someone at your level** | Close enough to keep up with each other |
| **Two complete beginners** | Nobody has to know anything first. A shared path gives both the next step. |

| A skill exchange | Python from zero, for two |
| --- | --- |
| [![The graph shows both directions: Carlos teaches SQL and wants Python](docs/evidence/complete/screenshots/discover-swap-1440x900.webp)](docs/evidence/complete/screenshots/discover-swap-1440x900.webp) | [![A shared path of five steps for two beginners](docs/evidence/complete/screenshots/shared-path-1440x900.webp)](docs/evidence/complete/screenshots/shared-path-1440x900.webp) |

### Your community, and beyond it

Communities are private: a class, a club, three friends. **Global discovery** is off until you switch it on. You choose the name and each fact that strangers see, and a private space opens only when both agree. For now it works only in the [demonstration on your own computer](#limits).

| People in other countries, with the difference in time | You decide what a stranger sees |
| --- | --- |
| [![Global discovery: Lukas could swap React for Python, and their clock is six hours ahead](docs/evidence/complete/screenshots/discover-beyond-1440x900.webp)](docs/evidence/complete/screenshots/discover-beyond-1440x900.webp) | [![Privacy settings with a switch for each fact, beside a preview](docs/evidence/complete/screenshots/settings-privacy-1440x900.webp)](docs/evidence/complete/screenshots/settings-privacy-1440x900.webp) |

### Agree on a time, and meet

The calendar marks the days when both are free, in your own time zone. A request can be accepted, declined or answered with another time. Nobody can be booked twice. When someone cancels, Peerloom first shows who is affected, and then other ways to learn the same skill.

| Choose a time | Your week |
| --- | --- |
| [![A calendar with the days when both are free](docs/evidence/complete/screenshots/ask-together-1440x900.webp)](docs/evidence/complete/screenshots/ask-together-1440x900.webp) | [![A week with an agreed session and one that waits for confirmation](docs/evidence/complete/screenshots/sessions-week-1440x900.webp)](docs/evidence/complete/screenshots/sessions-week-1440x900.webp) |
| **An agreed session: agenda, notes, lessons, call** | **It counts when both say that it took place** |
| [![An agreed SQL session with Asha](docs/evidence/complete/screenshots/session-agreed-1440x900.webp)](docs/evidence/complete/screenshots/session-agreed-1440x900.webp) | [![A session that asks whether it took place](docs/evidence/complete/screenshots/session-confirm-1440x900.webp)](docs/evidence/complete/screenshots/session-confirm-1440x900.webp) |

### Something to learn from

**76 checked lessons** by skill, level and language, and a **search of YouTube** for any other subject, through its official API. Both can be saved, finished and added to a session. "Checked" means that the link opens, the title matches and a level was set by hand. Nobody watched every video. YouTube's results stay in a part of their own and say that nobody reviewed them.

| Checked lessons | Results from YouTube: **invented in this picture** |
| --- | --- |
| [![Resources with a search and lessons by skill](docs/evidence/complete/screenshots/resources-1440x900.webp)](docs/evidence/complete/screenshots/resources-1440x900.webp) | [![Six video cards with invented titles and drawn pictures](docs/evidence/complete/screenshots/youtube-results-1440x900.webp)](docs/evidence/complete/screenshots/youtube-results-1440x900.webp) |

> The live demonstration searches YouTube with a real key. The automated tests use invented answers in the form that Google documents, and so does this picture. Without a key, the checked lessons and a link to YouTube remain.

### Keep going

A streak with one day off in each week, XP for confirmed sessions, finished lessons and what you write down, and eight achievements. The leaderboard covers one community and one week, and shows only people who joined it. **XP is not skill:** it never changes a level or who is suggested.

| Home | Progress | Leaderboard |
| --- | --- | --- |
| [![Home with the next session, a request and the streak](docs/evidence/complete/screenshots/home-1440x900.webp)](docs/evidence/complete/screenshots/home-1440x900.webp) | [![A streak of five days and a calendar of learning](docs/evidence/complete/screenshots/progress-1440x900.webp)](docs/evidence/complete/screenshots/progress-1440x900.webp) | [![The leaderboard of one week](docs/evidence/complete/screenshots/leaderboard-1440x900.webp)](docs/evidence/complete/screenshots/leaderboard-1440x900.webp) |

### Start without a form, or step by step

A guest gets a private copy of a busy club, with a profile that is already filled in. Someone with an account is asked for one thing at a time, and can stop at any point.

| Try as guest | First steps: when are you free? | For organisers: what is missing? |
| --- | --- | --- |
| [![Guest entry with six situations](docs/evidence/complete/screenshots/guest-entry-1440x900.webp)](docs/evidence/complete/screenshots/guest-entry-1440x900.webp) | [![A week to drag over](docs/evidence/complete/screenshots/welcome-time-1440x900.webp)](docs/evidence/complete/screenshots/welcome-time-1440x900.webp) | [![Skills that are wanted and that nobody offers](docs/evidence/complete/screenshots/community-skills-1440x900.webp)](docs/evidence/complete/screenshots/community-skills-1440x900.webp) |

## On a phone

| Home | Discover | Choose a time | Progress | First steps |
| --- | --- | --- | --- | --- |
| ![Home on a phone](docs/evidence/complete/screenshots/home-390x844.webp) | ![Discover on a phone](docs/evidence/complete/screenshots/discover-390x844.webp) | ![Choosing a time on a phone](docs/evidence/complete/screenshots/ask-together-390x844.webp) | ![Progress on a phone](docs/evidence/complete/screenshots/progress-390x844.webp) | ![First steps on a phone](docs/evidence/complete/screenshots/welcome-learn-390x844.webp) |

An emulated phone. **45 views, on a computer and a phone, are in the [gallery](docs/SCREENSHOTS.md).**

## Privacy and safety

- **Private by default.** Nobody outside a community can find its members.
- **Consent on both sides.** Strangers see only the name you chose and the facts you switched on. Your email and account name are never shown there.
- **A block works everywhere:** no suggestions, no contact, no requests.
- **Languages are never guessed** from a name or a country. They are what you enter. A guest's invented profile comes filled in and can be changed.
- **Your week is never shown as a whole.** Others see at most three times that you share. Someone who keeps changing their own hours could work out more, which is a [known limit](docs/SECURITY.md#working-out-someones-free-time).
- **Guests are apart.** Each has a private copy. It closes after two hours without use, and after eight hours at the latest, and is deleted by the next guest, the next start or the clean-up.
- **Deleting an account** erases your name, email, profile and private notes. Past sessions stay for the others, with "Former member". Text in shared notes stays, and safety reports are kept for a limited time.

No advertising, no analytics and no tracking. Words that you search for on YouTube go to YouTube, and its pictures load from there. [Threats and controls](docs/SECURITY.md)

## How matching works

People, skills and the links between skills form a graph. A question like "who can teach me SQL?" is a short path through it. Written rules decide who is eligible and who comes first. **There is no machine learning and no generative AI in it:** the same facts always give the same order.

```mermaid
flowchart TD
    A["Your community<br/>skills, levels, goals, free time"] --> B["Graph<br/>teaches, wants, related"]
    B --> C{"Who is possible?"}
    C -->|"one level above,<br/>open, has room"| D["Helpers<br/>ordered by four weights"]
    C -->|"same level or<br/>one apart"| E["Learning together<br/>ordered step by step"]
    C -->|"nobody"| F["A related skill,<br/>or a stated gap"]
    D --> G["Busy people<br/>move down"]
    G --> H["One list, never<br/>one score for both"]
    E --> H
    F --> H
    H --> I["Reasons and limits<br/>for each person"]
```

| For helpers | Weight | Full marks when |
| --- | ---: | --- |
| It serves your goal | 35 | The skill belongs to a goal that you set |
| A suitable level | 25 | They are one or two levels above you |
| Shared free time | 25 | Two hours in the week or more |
| Something in return | 15 | You can teach what they want to learn |

As someone's week fills up they move down, so that one good helper is not asked by everyone. Two learners are compared step by step instead: common language, same level, goal, shared time. People who have no language in common with you come last in the list. The weights are a judgement, written down **before** they were measured.

[The rules in full, with an example worked out by hand](docs/RECOMMENDATION_ENGINE.md)

## Architecture

```mermaid
flowchart TD
    UI["Browser<br/>React 19, TypeScript"] -->|"JSON"| WEB["Origin and size checks,<br/>protective headers"]
    WEB --> API["FastAPI<br/>permissions, limits, transactions"]
    API --> ENG["Matching engine<br/>plain Python, no database"]
    API --> DB[("PostgreSQL 16<br/>constraints and locks")]
    API -.->|"only with a key"| YT["YouTube<br/>Data API"]
```

One Docker image holds the interface, the API and the engine.

| Layer | Technology | Why |
| --- | --- | --- |
| Interface | React 19, TypeScript 7, Vite 8, Radix parts | Small, typed, each page loads on demand, accessible menus and dialogs |
| API | Python, FastAPI, Pydantic | Checked input, and an OpenAPI description from the code |
| Matching | Plain Python | Tested without a server or database. NetworkX is only its referee in tests. |
| Data | PostgreSQL 16, SQLAlchemy 2, Alembic | Exclusion constraints and row locks for bookings |
| Tests | pytest, Playwright, axe | Real database, real browser |
| Delivery | Docker, GitHub Actions | One image serves everything |

[Architecture and one request step by step](docs/ARCHITECTURE.md) · [Database](docs/DATABASE_DESIGN.md) · [Sessions](docs/SESSIONS.md) · [API](docs/API_CONTRACT.md)

## Decisions and trade-offs

| Choice | Gained | Given up |
| --- | --- | --- |
| Written rules, not a trained model | Explainable, repeatable, works with no history | It does not learn from behaviour |
| PostgreSQL, no graph database | Facts, locks and constraints in one place | The graph is built in memory for each question |
| One application, no separate services | A booking and its history are one transaction | Parts cannot be scaled alone |
| No background worker | Nothing else to run | Each read checks what has ended |
| No match percentage | No false precision | People cannot see how close two suggestions were |

[More, with the reasons](docs/ENGINEERING.md#decisions-and-what-they-cost) · [Every decision](docs/DECISION_LOG.md)

## Hard problems

| Problem | Solution |
| --- | --- |
| **Two people book the same person at the same moment.** Both checks can pass. | Accounts are locked in one order, and PostgreSQL itself refuses overlapping times |
| **A lost connection makes someone press twice.** | The key and the first answer are stored. A repeat gets that answer. |
| **The best helper would be suggested to everyone.** | Agreed sessions move a person down, and ties are broken differently for each reader |
| **YouTube allows 100 searches a day for the whole project.** | A shared cache for a week, equal searches joined, and budgets for each person and the day |
| **"Not free" can reveal someone's private week.** | The answer is the same when no times were entered |
| **A free server sleeps, but old data must go.** | A daily job at GitHub cleans the database directly |

[All of them](docs/ENGINEERING.md#hard-problems)

## Tests and results

On 29 December 2026 all 7 CI jobs passed on `main` ([`0efea23`](https://github.com/dhanushgowdars/Peerloom/commit/0efea23a7f2e491944fcccc80b3492a71326a264)).

| What | Result |
| --- | --- |
| Rules, permissions, isolation, simultaneous actions, deletion, security | **1,778 backend tests**, on a real PostgreSQL wherever data is involved |
| Whole journeys in Chromium, without a network | **88 browser tests**. Ten journeys run again at 768 and 360 pixels, so 108 runs in all. |
| Reasons and order, worked out again by a second program | **1,200** generated communities for helpers and **1,000** for learning together, no wrong reason |
| Load on the busiest tenth of helpers, against "most matching skills first" | **27% lower** with 60 people, **32% lower** with 120 |
| First partner without a common language, 60 people | **5.6%**, against 30.7% for a random allowed partner |
| Suggestions in a community of 500, limit 300 ms | 95 of 100 within **172 ms** for helpers and **210 ms** with every kind of partner, on one cloud computer with nothing else running |

All people and communities in these measurements are **synthetic**. They show that the rules do what they say, and nothing about real learning. They also show where Peerloom is **no better**: always asking the least busy person spreads the load better, small groups gain less, and it rarely helps more people find someone.

[How it is tested](docs/TESTING_STRATEGY.md) · [All evidence, with failures](docs/evidence/README.md)

## Technical skills demonstrated

| Skill | Where |
| --- | --- |
| Graph-based recommendation and algorithm design | [`backend/engine`](backend/engine), [the rules](docs/RECOMMENDATION_ENGINE.md) |
| Honest evaluation: baselines, fixed seeds, an independent checker | [`backend/benchmark`](backend/benchmark), [evidence](docs/evidence/README.md) |
| Relational modelling, migrations, concurrency | [Database design](docs/DATABASE_DESIGN.md), [`test_concurrency.py`](backend/tests/test_concurrency.py) |
| API design and integration of an outside API | [Contract](docs/API_CONTRACT.md), [YouTube](docs/YOUTUBE.md) |
| Security, permissions, privacy | [Security](docs/SECURITY.md), [`test_permissions.py`](backend/tests/test_permissions.py) |
| Responsive, accessible interface with its own design system | [`frontend/src/ui`](frontend/src/ui), [design system](docs/design/brand/README.md) |
| Automated testing, CI/CD, hosting on free plans | [Testing](docs/TESTING_STRATEGY.md), [workflows](.github/workflows) |

## Try it

You need [Docker](https://www.docker.com/products/docker-desktop/) and Git. No account, key or other service. On Windows, start Docker Desktop first, and use PowerShell.

```bash
git clone https://github.com/dhanushgowdars/Peerloom.git
```

```bash
cd Peerloom/backend
```

```bash
docker compose up --build --wait
```

Open <http://localhost:8000>, and press **Try as guest**. The [tour](docs/DEMO.md) takes five minutes, and says what to do if it does not start. The interactive API documentation is at <http://localhost:8000/docs>, and needs the internet. To develop, see the [backend](backend/README.md) and the [interface](frontend/README.md).

## Deployment

**Live:** <https://peerloom.onrender.com>. A demonstration for guests only, on free plans: one Docker image at Render, a database at Neon and a daily clean-up at GitHub. Accounts and global discovery are switched off there. [How it is set up](docs/DEPLOYMENT.md) · [What was checked](docs/evidence/release/README.md)

## Limits

- **Nobody has used it in a real class or club**, so its value there is not known.
- **Global discovery is off on every public server**, also in the guest demonstration. It works on your own computer with invented people. It stays off until emails are confirmed, someone handles reports, and there is advice on younger users.
- **No email.** Nobody is told outside the application, and a forgotten password is reset by whoever runs the server.
- **Levels are what people say about themselves.**
- **Tested in Chromium only.** Not with a screen reader, on Windows or on a real phone. On the public server, a script checks the API and the first page, and not every screen.

## Documentation

The [index](docs/README.md) lists everything, by reader. The most useful:

[Engineering notes](docs/ENGINEERING.md) · [Architecture](docs/ARCHITECTURE.md) · [Recommendation engine](docs/RECOMMENDATION_ENGINE.md) · [Database](docs/DATABASE_DESIGN.md) · [Sessions](docs/SESSIONS.md) · [API](docs/API_CONTRACT.md) · [YouTube](docs/YOUTUBE.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING_STRATEGY.md) · [Current status](docs/HANDOFF.md)

Peerloom began as **SkillSync**, a two-day prototype. It is [described separately](docs/ORIGINAL_PROTOTYPE.md) and kept unchanged in [`skill-sync/`](skill-sync).

## Credits

Portraits: [Open Peeps](https://www.openpeeps.com) by Pablo Stanley (CC0). Type: [Mona Sans](https://github.com/github/mona-sans) (OFL 1.1). Icons: [Lucide](https://lucide.dev) (ISC). YouTube is a trademark of Google LLC. Peerloom is not connected with it.

## Author

**Dhanush R S** · [github.com/dhanushgowdars](https://github.com/dhanushgowdars)
