# Handoff

Start here when resuming work. This page describes the present only. Rewrite it at the end of every phase, or whenever work pauses.

**Last updated:** 28 December 2026

## Where things stand

- **Phases 0 to 2 are complete** and merged.
- **Phase 3 is built and verified.** Pull request 4 is waiting for the owner's review. The [evidence](evidence/phase-3/README.md) covers every criterion.
- **The backend is complete.** There is no interface yet, and **Phase 4 is not authorised**.
- The original app in `skill-sync/` is unchanged and preserved as `legacy-v0`.

## What works now

The [backend](../backend/README.md) carries someone from an empty account to a completed session: spaces, invites, profiles, suggestions with reasons, requests, swaps, open seats, cancellation with replacements, and reflections. Suggestions count booked sessions. `backend/tests/test_journey.py` is the shortest way to see the whole path. A sample space has 64 invented members.

## Next action

1. The owner reviews and merges pull request 4.
2. The owner publishes the tag `m3-sessions` on that merge commit:

   ```bash
   git fetch origin main
   ```

   ```bash
   git tag -a m3-sessions origin/main -m "Phase 3: backend complete"
   ```

   ```bash
   git push origin m3-sessions
   ```

   Run these before anything else is merged, so that the tag marks the right commit.
3. The owner authorises Phase 4, the plain walkthrough. Follow the [phase procedure](phases/README.md).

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
| Phase 2 | `888b5ee16e0a7b2e085fa8d892c1e1db5a877f99` |
| Phase 3 code | `e4b5ff2`, branch `phase-3-sessions` |
| Next tag | `m3-sessions`, on the merge of pull request 4 |

## Things to know

- **Adding an endpoint inside a space** needs an entry in `backend/tests/test_permissions.py`. The build fails without one.
- **Adding a permission** means changing `backend/app/permissions.py` and the table in the product specification together. A test compares them.
- **Locking several rows** must follow the [locking order](DATABASE_DESIGN.md#locking-order).
- **Cancelling needs the version from the preview.** This is how people see exactly whom they affect.
- **Tests move time with the `clock` fixture.** Code must use `app/clock.py`, never the system time directly.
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
| Approve decisions D48 to D58, merge pull request 4, and publish `m3-sessions` | Before Phase 4 |
| Whether Phase 4 includes changing an email or password and deleting an account | When authorising Phase 4 |
| Name, licence, hosting and the future of `skill-sync/` | Phase 6 |
