# Handoff

Start here when resuming work. This page describes the present only. Rewrite it at the end of every phase, or whenever work pauses.

**Last updated:** 28 December 2026

## Where things stand

- **Phase 0 is finished and accepted in principle.** Pull request 1 is waiting for the owner to merge it.
- **Phase 1 is not authorised.** No Peerloom code exists.
- The original app in `skill-sync/` is unchanged and preserved as `legacy-v0`.

## Next action

1. The owner merges pull request 1.
2. The owner tags the merge commit as `m0-baseline`.
3. The owner authorises Phase 1.
4. Follow the [phase procedure](phases/README.md) before writing any code.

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
| Working branch | `claude/beautiful-lamport-l7m1om` |
| Last commit before these documents | `045871379e84cb1a5ac6e398ec7aaa954f61ab0a` |
| CI | None configured |

## Things to know

- **Git identity.** A new environment may use a different default. Set the name and email used on commit `0458713` for this repository, then check both the author and committer.
- **Tags.** The cloud environment used so far could not push tags. The owner creates them.
- **Signatures.** Commits made there appear as "Unverified" on GitHub, because the signing key is not registered to the owner.
- **Docker.** It was not running there, so container set-ups could not be tested. Phase 1 needs PostgreSQL available for its tests.
- **Do not repeat the product research.** Its conclusions are in the roadmap.

## Waiting on the owner

| Item | Needed by |
| --- | --- |
| Merge pull request 1 and authorise Phase 1 | Before any code |
| Confirm email and password sign-in (D15) | Start of Phase 1 |
| Name, licence, hosting and the future of `skill-sync/` | Phase 6 |
