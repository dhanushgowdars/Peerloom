import uuid
from collections.abc import Iterable
from typing import Annotated

from fastapi import APIRouter, Depends

from app.accounts.models import Membership
from app.db import Db
from app.deps import require
from app.discovery import schemas as s
from app.discovery import service
from app.discovery.replacements import find_replacements
from app.discovery.service import Snapshot
from app.permissions import Action
from app.schemas import Limit, PersonRef, SkillRef
from engine import RULES
from engine.combine import Item
from engine.graph import Link
from engine.suggest import Reason
from engine.together import Fact

OWN_LEVEL = {"same_level", "near_level"}  # Where 0 means "new to it", and must be said

router = APIRouter(prefix="/spaces/{space_id}", tags=["discovery"])

Viewer = Annotated[Membership, Depends(require(Action.VIEW_SPACE))]
Party = Annotated[Membership, Depends(require(Action.ANSWER))]
TimeViewer = Annotated[Membership, Depends(require(Action.VIEW_SHARED_TIME))]


def _person(snapshot: Snapshot, id_: uuid.UUID) -> PersonRef:
    return PersonRef(id=id_, display_name=snapshot.names[id_], portrait=snapshot.portraits[id_])


def _people(snapshot: Snapshot, ids: Iterable[uuid.UUID]) -> list[PersonRef]:
    people = [_person(snapshot, id_) for id_ in ids]
    return sorted(people, key=lambda p: (p.display_name.lower(), p.id))


def _skill(snapshot: Snapshot, id_: uuid.UUID) -> SkillRef:
    return SkillRef(id=id_, name=snapshot.skills[id_].name)


def _links(links: Iterable[Link]) -> list[s.LinkOut]:
    return [s.LinkOut(kind=link.kind, source=link.source, target=link.target) for link in links]


def _reason(snapshot: Snapshot, reason: Reason, time_zone: str) -> s.ReasonOut:
    times = []
    for start, end in reason.windows:
        first, last = (service.local_time(snapshot.monday, m, time_zone) for m in (start, end))
        times.append(
            s.SharedTime(
                weekday=first.weekday(),
                start=f"{first:%H:%M}",
                end=f"{last:%H:%M}",
                minutes=end - start,
            )
        )
    goals = snapshot.goals.get(reason.skills[0], []) if reason.code == "serves_goal" else []
    return s.ReasonOut(
        code=reason.code,
        skills=[_skill(snapshot, id_) for id_ in reason.skills],
        levels=reason.levels if reason.levels or reason.code in OWN_LEVEL else None,
        goals=goals,
        times=times,
        languages=list(reason.languages) if isinstance(reason, Fact) else [],
        interests=list(reason.interests) if isinstance(reason, Fact) else [],
    )


@router.get("/suggestions")
def get_suggestions(
    me: TimeViewer,
    db: Db,
    skill_id: uuid.UUID | None = None,
    limit: Limit = 20,
    relationship: s.RelationshipFilter | None = None,
) -> s.SuggestionsOut:
    """Who could help with one skill, or with everything on your learning list, and why.

    With a `relationship`, the answer can also hold people who would learn a skill together with
    you, and says which languages you share. `any` shows the kind that you prefer first.
    Without it, only helpers are given.
    """
    items: list[Item]
    if relationship is None:
        snapshot, myself, usual = service.get_suggestions(db, me, skill_id, limit)
        items, gaps, hidden = [Item(p, "mentor") for p in usual.people], usual.gaps, 0
    else:
        snapshot, myself, found = service.get_combined(db, me, skill_id, limit, relationship)
        items, gaps, hidden = list(found.items), found.gaps, found.hidden_by_language
    zone = me.user.time_zone
    hints: list[s.Hint] = []
    if skill_id is None and not any(myself.wants(skill) for skill in myself.learns):
        hints.append("add_skills_to_learn")
    if not myself.week:
        hints.append("add_free_time")
    return s.SuggestionsOut(
        items=[
            s.SuggestionOut(
                person=_person(snapshot, item.person.member_id),
                wanted=_skill(snapshot, item.person.wanted),
                taught=_skill(snapshot, item.person.taught),
                related=not item.person.direct,
                reasons=[_reason(snapshot, r, zone) for r in item.person.reasons],
                warnings=[_reason(snapshot, r, zone) for r in item.person.warnings],
                relationship=item.relationship,
                exchange=item.exchange,
            )
            for item in items[:limit]
        ],
        total=len(items),
        gaps=[
            s.GapOut(
                skill=_skill(snapshot, gap.skill),
                teachers=gap.teachers,
                closed=gap.closed,
                not_above=gap.not_above,
                full=gap.full,
            )
            for gap in gaps
        ],
        hints=hints,
        time_zone=zone,
        rule_version=RULES if relationship is None else service.ALL_RULES,
        hidden_by_language=hidden,
    )


@router.get("/graph")
def get_graph(me: Viewer, db: Db, lens: s.AnyLens = "help_me", limit: Limit = 30) -> s.GraphOut:
    """The people and skills around you: who can help you, whom you can help, or past sessions."""
    snapshot, view, connections = service.get_graph(db, me, lens, limit)
    return s.GraphOut(
        me=_person(snapshot, me.id),
        lens=lens,
        people=[_person(snapshot, id_) for id_ in view.people],
        people_total=view.people_total,
        skills=[_skill(snapshot, id_) for id_ in view.skills],
        links=_links(view.links),
        connections=[s.ConnectionOut.model_validate(c) for c in connections],
    )


@router.get("/graph/path")
def get_path(to: uuid.UUID, me: Viewer, db: Db) -> s.PathOut:
    """How you are connected to a person or a skill in this space."""
    snapshot, links = service.get_path(db, me, to)
    ids = [me.id]
    for link in links or []:
        ids.append(link.target if ids[-1] == link.source else link.source)
    return s.PathOut(
        connected=links is not None,
        nodes=[
            _person(snapshot, id_) if id_ in snapshot.names else _skill(snapshot, id_)
            for id_ in (ids if links is not None else [])
        ],
        links=_links(links or []),
    )


@router.post("/graph/what-if")
def what_if(body: s.WhatIfIn, me: Viewer, db: Db) -> s.WhatIfOut:
    """Preview reaching a level in a skill. Nothing is saved."""
    snapshot, result = service.preview_skill(db, me, body.skill_id, body.level)
    return s.WhatIfOut(
        skill=_skill(snapshot, body.skill_id),
        level=body.level,
        can_help=_people(snapshot, result.can_help),
        new_swaps=_people(snapshot, result.new_swaps),
        ended_swaps=_people(snapshot, result.ended_swaps),
    )


@router.get("/sessions/{session_id}/replacements", tags=["sessions"])
def get_replacements(
    session_id: uuid.UUID, me: Party, db: Db, limit: Limit = 10
) -> s.ReplacementsOut:
    """Other ways to learn the same skill, for a learner whose session was cancelled."""
    snapshot, lost, found = find_replacements(db, me, session_id, limit)
    zone = me.user.time_zone
    return s.ReplacementsOut(
        skill=_skill(snapshot, lost.skill_id),
        items=[
            s.ReplacementOut(
                kind="open_session" if item.session_id else "person",
                person=_person(snapshot, item.person_id),
                session_id=item.session_id,
                starts_at=item.starts_at,
                ends_at=item.ends_at,
                time_changes=item.time_changes,
                relationship=item.relationship,
                reasons=[_reason(snapshot, r, zone) for r in item.suggestion.reasons]
                if item.suggestion
                else [],
            )
            for item in found
        ],
    )
