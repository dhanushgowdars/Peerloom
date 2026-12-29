# Peerloom

**Learn it from someone in the room.** Peerloom shows who in your class, club or cohort can teach you a skill, says why, and helps you agree a time.

![The first page: people who teach run down, people who want to learn run across, and where they cross someone can help](docs/evidence/phase-5/screenshots/01-landing-desktop.webp)

> **Status:** the backend is complete and verified. The owner did not accept the design in these pictures, and chose a [new one](docs/design/v2/README.md) that is not built into the app yet. The owner's own walkthrough has not been done yet. See the [current status](docs/HANDOFF.md). Everyone in the sample and in these pictures is invented.

## What it does

| | |
| --- | --- |
| **Find people** | Shows who teaches what you want, with facts you can check: the skill, the level they give themselves, your goal, the hours you are both free, and a possible swap |
| **Swap** | Proposes two sessions with one answer, when each of you teaches what the other wants |
| **Agree a time** | Ask, accept, decline or suggest another time. Nobody can be booked twice. |
| **Meet** | A shared agenda and notes, and one to three learners |
| **Recover** | When someone cancels, shows who is affected first, and then other ways to learn the same skill |
| **Confirm** | A session counts when the teacher and a learner both say that it took place. It never raises a level by itself. |
| **Connections** | The same links as a picture and as a list, and a preview of what would change if you learned something |
| **Organise** | Invites, roles, and which skills are wanted and not offered. Organisers never see who asked and was not answered. |

There is no match percentage, because nobody can measure how well two people will get on. If nobody teaches a skill, it says so.

![Suggestions with reasons, and a small picture of the same people](docs/evidence/phase-5/screenshots/06-find-desktop.webp)

| Home | Connections | A session |
| --- | --- | --- |
| ![Home on a phone](docs/evidence/phase-5/screenshots/05-home-phone.webp) | ![Connections on a phone](docs/evidence/phase-5/screenshots/09-connections-other-phone.webp) | ![A session on a phone](docs/evidence/phase-5/screenshots/13-session-phone.webp) |

[Every page, on a computer and a phone](docs/evidence/phase-5/README.md#screens)

## Try it

You need [Docker](https://www.docker.com/products/docker-desktop/) and Git. No account, key or other service is needed. On Windows, start Docker Desktop first, and use PowerShell.

```bash
git clone --branch design/peerloom-frontend https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom
```

```bash
cd peerloom/backend
```

```bash
docker compose up --build --wait
```

Open <http://localhost:8000>, and press **Enter the sample space as a member**. The [demonstration](docs/DEMO.md) takes about five minutes, and says what to do if it does not start.

## How it is built

```mermaid
flowchart LR
    UI["Interface<br/>React, TypeScript"] -->|"JSON, one description"| API["API<br/>FastAPI"]
    API --> E["Suggestions<br/>plain functions, no database"]
    API --> DB[("PostgreSQL")]
```

- **One application and one database.** The server also sends the interface, so the demonstration works without the internet.
- **Suggestions are rules, not a trained model.** They weigh the gap in level, the reader's goals, shared hours and a possible swap, and count against teachers whose week is filling up. [How they work](docs/RECOMMENDATION_ENGINE.md)
- **Checked and compared.** The rules are checked on 1,200 generated spaces, and compared with simpler rules. The results, including where they do not help, are in the [benchmark](docs/evidence/phase-2/README.md). The data is synthetic, so this says nothing about real learning.
- **Safe when two people act at once.** Double bookings and full sessions are refused by the database itself. [Database design](docs/DATABASE_DESIGN.md)
- **The design is woven.** Saffron is what people offer, petrol is what they want, and a thread shows how far something has come: dotted, dashed, solid, then woven. [Design](docs/design/brand/README.md)

| Topic | Document |
| --- | --- |
| API | [Contract](docs/API_CONTRACT.md) and [OpenAPI file](docs/api/openapi.json) |
| Structure | [Architecture](docs/ARCHITECTURE.md) |
| Threats and controls | [Security](docs/SECURITY.md) |
| Develop | [Backend](backend/README.md) and [interface](frontend/README.md) |
| Plan and decisions | [Roadmap](docs/PEERLOOM_ROADMAP.md) and [decision log](docs/DECISION_LOG.md) |

## How it is tested

| What | How much |
| --- | --- |
| Rules, permissions, bookings at the same moment, deletion, security | 1,142 backend tests on a real PostgreSQL |
| Whole journeys in a browser, with no network, at 360, 768 and 1280 pixels | 10 journeys at each width |
| Accessibility, keyboard, failures, long texts, reduced motion, smoothness | 13 browser tests |

[The latest results](docs/evidence/phase-5/README.md) list what was not tested as well.

## Limits

- No email. Nobody is told outside the application, and a forgotten password is set by whoever runs the server.
- Levels are what people say about themselves.
- Tested in Chromium only, and not with a screen reader, on Windows or in a real deployment.
- Nobody has used it in a real class or club yet, so its value there is not known.

## The original

Peerloom began as SkillSync, a two-day prototype. It is [described separately](docs/ORIGINAL_PROTOTYPE.md) and kept unchanged in `skill-sync/`.

## Author

Dhanush R S
GitHub: https://github.com/dhanushgowdars
