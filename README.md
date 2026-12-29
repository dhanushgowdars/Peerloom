# Peerloom

**Someone in your group already knows it.** Peerloom shows who in your class, club or cohort can teach you a skill, or learn it with you. It says why, and helps you agree a time.

![The first page: people with what they want to learn and what they can teach](docs/evidence/complete/screenshots/landing-1440x900.webp)

> **Status:** everything in the [approved scope](docs/COMPLETE_SCOPE.md) is built and tested. The owner has not accepted the look yet, and has not done the walkthrough of the backend. It is not deployed anywhere. See the [current status](docs/HANDOFF.md). Everyone in the demonstration and in these pictures is invented.

## What it does

| | |
| --- | --- |
| **Four ways to learn** | From someone who knows more, in a swap, with someone at your level, or together as two complete beginners |
| **Reasons, not scores** | Levels as people gave them, your goal, shared free time, a common language. There is no match percentage, because nobody can measure how well two people will get on. |
| **People beyond your community** | Off until you switch it on. You choose each fact that strangers see. A private space opens only after both agree. |
| **Agree a time** | Ask, accept, decline or suggest another time, also across time zones. Nobody can be booked twice. |
| **Meet and confirm** | A shared agenda, a link for the call, notes and lessons. A session counts when both sides say that it took place. |
| **Recover** | When someone cancels, shows who is affected first, and then other ways to learn the same skill |
| **Lessons** | 76 checked links to free lessons, by skill and level, and two paths for pairs who start from nothing |
| **Progress** | XP, a streak with one day off in each week, achievements, and a board that only those who join it are on. XP never changes a level or who is suggested. |
| **Organise** | Invites, roles, and which skills are wanted and not offered |
| **Try as guest** | A private copy of a busy club, made for one visitor and deleted afterwards |

![Discover: two people who are both new to machine learning, and when they are both free](docs/evidence/complete/screenshots/discover-1440x900.webp)

| Home | Discover | A session |
| --- | --- | --- |
| ![Home on a phone](docs/evidence/complete/screenshots/home-390x844.webp) | ![Discover on a phone](docs/evidence/complete/screenshots/discover-390x844.webp) | ![A session on a phone](docs/evidence/complete/screenshots/session-agreed-390x844.webp) |

[Every page, on a computer and a phone](docs/evidence/complete/README.md#screens)

## Try it

You need [Docker](https://www.docker.com/products/docker-desktop/) and Git. No account, key or other service is needed. On Windows, start Docker Desktop first, and use PowerShell.

```bash
git clone --branch peerloom-complete https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom
```

```bash
cd peerloom/backend
```

```bash
docker compose up --build --wait
```

Open <http://localhost:8000>, and press **Try as guest**. The [demonstration](docs/DEMO.md) takes about five minutes, and says what to do if it does not start.

## How it is built

```mermaid
flowchart LR
    UI["Interface<br/>React, TypeScript"] -->|"JSON, one description"| API["API<br/>FastAPI"]
    API --> E["Suggestions<br/>plain functions, no database"]
    API --> DB[("PostgreSQL")]
```

- **One application and one database.** The server also sends the interface, so the demonstration works without the internet.
- **Suggestions are rules, not a trained model.** They weigh the gap in level, the reader's goals, shared hours and a possible swap, and count against teachers whose week is filling up. Learning together has its own rules, and was evaluated on its own. [How they work](docs/RECOMMENDATION_ENGINE.md)
- **Checked and compared.** The rules are checked on 1,200 generated spaces, and compared with simpler rules. The results, including where they do not help, are in the [benchmark](docs/evidence/phase-2/README.md). The data is synthetic, so this says nothing about real learning.
- **Safe when two people act at once.** Double bookings and full sessions are refused by the database itself. [Database design](docs/DATABASE_DESIGN.md)
- **The design is about people.** Portraits, large type and one strong colour on each page. [How it was chosen](docs/design/v2/README.md)

| Topic | Document |
| --- | --- |
| API | [Contract](docs/API_CONTRACT.md) and [OpenAPI file](docs/api/openapi.json) |
| Structure | [Architecture](docs/ARCHITECTURE.md) |
| Threats and controls | [Security](docs/SECURITY.md) |
| Lessons and how they were checked | [Learning resources](docs/LEARNING_RESOURCES.md) |
| Develop | [Backend](backend/README.md) and [interface](frontend/README.md) |
| Plan and decisions | [Roadmap](docs/PEERLOOM_ROADMAP.md) and [decision log](docs/DECISION_LOG.md) |

## How it is tested

| What | How much |
| --- | --- |
| Rules, permissions, isolation of guests, things that happen at the same moment, deletion, security | 1,657 backend tests on a real PostgreSQL |
| Whole journeys in a browser, with no network, at 360, 768 and 1280 pixels | 99 browser tests, with 10 whole journeys at all three widths |
| Every page at five sizes: accessibility, sideways scrolling, errors | A script that also takes the pictures |

[The latest results](docs/evidence/complete/README.md) list what was not tested as well.

## Limits

- No email. Nobody is told outside the application, and a forgotten password is set by whoever runs the server.
- Levels are what people say about themselves.
- Tested in Chromium only, and not with a screen reader, on Windows or in a real deployment.
- Strangers can meet only in demonstrations. A public server refuses it until email is confirmed, someone handles reports, and there is advice on younger users.
- Titles, languages and levels of the lessons were checked, but nobody watched the videos.
- Nobody has used it in a real class or club yet, so its value there is not known.

## The original

Peerloom began as SkillSync, a two-day prototype. It is [described separately](docs/ORIGINAL_PROTOTYPE.md) and kept unchanged in `skill-sync/`.

## Author

Dhanush R S
GitHub: https://github.com/dhanushgowdars
