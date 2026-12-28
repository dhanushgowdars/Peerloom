# Handoff

Start here when resuming work. This page describes the present only. Rewrite it at the end of every phase, or whenever work pauses.

**Last updated:** 28 December 2026

## Where things stand

- **Phases 0 and 1 are complete** and merged.
- **Phase 2 is built and verified.** Pull request 3 is waiting for the owner's review. The [evidence](evidence/phase-2/README.md) covers every criterion.
- **Phase 3 is not authorised.** There are no requests, sessions or interface yet.
- The original app in `skill-sync/` is unchanged and preserved as `legacy-v0`.

## What works now

The [backend](../backend/README.md) handles accounts, spaces, invites, roles and profiles. It also suggests people with reasons, states gaps, draws the graph around a member, finds shortest connections, previews a new skill, and gives organisers counts of skills wanted and offered. A sample space has 64 invented members.

## Next action

1. The owner reviews and merges pull request 3. No tag is needed.
2. The owner authorises Phase 3.
3. Follow the [phase procedure](phases/README.md). In Phase 3, fill in `sessions` on the engine's `Member` from booked sessions. **Until then, suggestions do not spread load fairly.**

## Read in this order

1. [Master roadmap](PEERLOOM_ROADMAP.md), for scope, phases and acceptance criteria
2. [Decision log](DECISION_LOG.md), for decisions from D21 onwards
3. [Phase procedure](phases/README.md), for status and required steps
4. The technical document for the work in hand:

| Topic | Document |
| --- | --- |
| Requirements, permissions, terms | [Product specification](PRODUCT_SPECIFICATION.md) |
| Modules and request handling | [Architecture](ARCHITECTURE.md) |
| Tables, constraints, locking | [Database design](DATABASE_DESIGN.md) |
| Endpoints and errors | [API contract](API_CONTRACT.md) |
| Ranking, reasons, benchmark | [Recommendation engine](RECOMMENDATION_ENGINE.md) |
| Suites and reporting | [Testing strategy](TESTING_STRATEGY.md) |
| Threats and controls | [Security](SECURITY.md) |
| Design stages and toolkit | [Frontend roadmap](FRONTEND_ROADMAP.md) |

## Reference points

| | |
| --- | --- |
| Original project | `86cd31d75df71b00712a0d854b3fabe8fb1eec63`, tag `legacy-v0` |
| Phase 0 | `471d6afcebfc9696589cd65c2f2a3ef31ea73791`, tag `m0-baseline` |
| Phase 1 | `9c338dd12198511d7286d1245ca1bb9eaab3b94a` |
| Phase 2 code | `bcc3257`, branch `phase-2-discovery` |
| Next tag | `m3-sessions`, when the backend is complete |

## Things to know

- **Adding an endpoint inside a space** needs an entry in `backend/tests/test_permissions.py`. The build fails without one.
- **Adding a permission** means changing `backend/app/permissions.py` and the table in the product specification together. A test compares them.
- **Changing a ranking rule** needs a new `RULES` value in `backend/engine/__init__.py`, new benchmark seeds, and a new results folder. Keep the old results. CI fails if the committed results cannot be reproduced.
- **The checker in `backend/tests/engine/` must never import the engine's functions.** It is a second opinion.
- **Changing the sample data** changes its fingerprint in `backend/tests/test_sample.py`. Update it only on purpose.
- **Each person has one row for each skill and direction.** Weekly limits are on the membership.
- **Git identity.** A new environment may use a different default. Set the name and email used on commit `0cbee16` for this repository, then check both the author and committer. Leave out co-author trailers and session links.
- **Signatures.** Commits made in the cloud environment appear as "Unverified" on GitHub, because the signing key is not registered to the owner.
- **PostgreSQL in the cloud environment.** The programs are installed but not running. Start a temporary server, or run `dockerd`.
- **Do not repeat the product research.** Its conclusions are in the roadmap.

## Waiting on the owner

| Item | Needed by |
| --- | --- |
| Approve the ranking rules, and merge pull request 3 | Before Phase 3 |
| Whether Phase 4 includes changing an email or password and deleting an account | When authorising Phase 4 |
| Name, licence, hosting and the future of `skill-sync/` | Phase 6 |
