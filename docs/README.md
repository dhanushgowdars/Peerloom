# Documentation

Peerloom is documented for three kinds of reader. Start with the one that is you.

| You want to | Read, in this order |
| --- | --- |
| **See what it is**, in five minutes | [README](../README.md) · [Guided demonstration](DEMO.md) · [Screenshots](SCREENSHOTS.md) |
| **Judge the engineering** | [Engineering notes](ENGINEERING.md) · [Architecture](ARCHITECTURE.md) · [Recommendation engine](RECOMMENDATION_ENGINE.md) · [Testing](TESTING_STRATEGY.md) |
| **Run or change it** | [Backend](../backend/README.md) · [Interface](../frontend/README.md) · [API](API_CONTRACT.md) · [Handoff](HANDOFF.md) |

## How it works

| Document | What is in it |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | Parts, modules, and what happens in one request |
| [Recommendation engine](RECOMMENDATION_ENGINE.md) | Who is eligible, the order, the reasons, and how it was measured |
| [Database design](DATABASE_DESIGN.md) | Tables and relationships, constraints, locks and migrations |
| [Sessions](SESSIONS.md) | From a request to a confirmed session, times, clashes and cancellations |
| [API](API_CONTRACT.md) | Endpoints, sign-in, errors and repeats. Machine-readable: [OpenAPI](api/openapi.json) |
| [YouTube](YOUTUBE.md) | Search, cache, quota, storage and failures |
| [Security and privacy](SECURITY.md) | Sign-in, permissions, isolation of guests, threats and controls |
| [Testing](TESTING_STRATEGY.md) | What is tested, how, and the verified results |
| [Learning resources](LEARNING_RESOURCES.md) | How the 76 lessons were checked |
| [Design system](design/brand/README.md) | Colours, type, portraits, words and motion |

## Running it

| Document | What is in it |
| --- | --- |
| [Demonstration](DEMO.md) | Start it with Docker, and a tour of five minutes |
| [Deployment](DEPLOYMENT.md) | The free public demonstration at <https://peerloom.onrender.com>, step by step |
| [YouTube key](YOUTUBE_SETUP.md) | How to make and set one |
| [Owner walkthrough](OWNER_WALKTHROUGH.md) | The last acceptance by the owner. **Not done yet.** |

## Requirements and history

Nothing here is rewritten afterwards. A decision that changed is marked as replaced, and stays.

| Document | What is in it |
| --- | --- |
| [Roadmap](PEERLOOM_ROADMAP.md) | The first plan, with phases and acceptance criteria |
| [Complete scope](COMPLETE_SCOPE.md) | The approved plan for the final product, with 50 criteria |
| [Product specification](PRODUCT_SPECIFICATION.md) | Requirements, permissions and terms |
| [Decision log](DECISION_LOG.md) | Every decision, with its reason |
| [Phases](phases/README.md) and [evidence](evidence/README.md) | What was planned, built and measured in each phase, with failures |
| [Frontend roadmap](FRONTEND_ROADMAP.md), [from interface to API](FRONTEND_BACKEND_MAP.md) | How the interface was planned |
| [Design history](design/README.md) | Directions that were tried, and the one that was rejected |
| [The original prototype](ORIGINAL_PROTOTYPE.md) | SkillSync, kept unchanged in `skill-sync/` |

## Checking the documents

```bash
python3 docs/evidence/check_docs.py
```

It checks links, headings, tables and references to criteria and decisions.
