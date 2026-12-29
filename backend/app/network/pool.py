"""Picks at most 1,000 people in the database, for the engine to put in order."""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal

from sqlalchemy import (
    ColumnElement,
    Select,
    and_,
    case,
    func,
    literal,
    or_,
    select,
    true,
    union_all,
)
from sqlalchemy.orm import Session

from app.network.facts import Facts, any_of, read_shown, shown
from app.network.matching import Someone, usual_week, zones_near
from app.network.models import DiscoveryProfile, DiscoverySkill
from engine.model import Member

MOST = 1000
MOST_FOR_A_SKILL = 200
# Without a filter, language and level are compared for this many people for each skill. They
# are different for each viewer. With a filter, everyone inside it is compared.
COMPARED = 1000

Scope = Literal["worldwide", "country", "city", "institution", "department"]
Kind = Literal["mentor", "together", "can_help"]


@dataclass(frozen=True)
class Search:
    """What the database needs to know. `people` are the accounts this person could ever see."""

    user_id: uuid.UUID
    people: Select[uuid.UUID, str]
    hidden: frozenset[uuid.UUID]
    me: Someone
    shown: Facts  # What I show, which is all that a scope may use
    scope: Scope
    language: str | None
    moment: datetime


def _inside(search: Search) -> list[ColumnElement[bool]]:
    """The scope and language, compared only with what the other person shows."""
    mine, theirs = search.shown, shown.c
    found: list[ColumnElement[bool]] = []
    if search.scope == "country":
        found.append(theirs.country_code == mine.country_code)
    elif search.scope == "city":
        found.append(func.lower(theirs.city) == func.lower(mine.city))
        if mine.country_code:  # Two cities can have one name. A hidden country excludes nobody.
            found.append(func.coalesce(theirs.country_code, mine.country_code) == mine.country_code)
    elif search.scope == "institution":
        found.append(theirs.institution_id == mine.institution_id)
    elif search.scope == "department":
        found.append(theirs.department == mine.department)
    if search.language:
        found.append(theirs.languages.contains([{"code": search.language}]))
    return found


def _fits(search: Search, skill: uuid.UUID, kind: Kind) -> tuple[ColumnElement[bool], Any]:
    """Who qualifies for a skill, and how well their level suits. Lower is better."""
    row, mine = DiscoverySkill, search.me.member.level(skill)
    if kind == "mentor":
        rule = and_(row.direction == "teach", row.level > mine)
        return rule, case((row.level - mine <= 2, 0), else_=1)
    if kind == "can_help":
        rule = and_(row.direction == "learn", row.level < mine)
        return rule, case((mine - row.level <= 2, 0), else_=1)
    rule = and_(row.direction == "learn", row.study_together, row.level.between(mine - 1, mine + 1))
    return rule, func.abs(row.level - mine)


def _query(
    search: Search, wanted: list[tuple[uuid.UUID, Kind]], limits: list[int]
) -> Select[int, uuid.UUID, int]:
    """For each wanted skill and kind: the people chosen, and how many there were.

    One query for everything, because reading 50,000 people once takes longer than the rest.
    """
    row, theirs = DiscoverySkill, shown.c
    people = search.people.subquery("people")
    # Fixed for one viewer but different between viewers, so nobody is always left out.
    seed = search.me.member.id.int >> 65
    parts = []
    for number, (skill, kind) in enumerate(wanted):
        rule, level = _fits(search, skill, kind)
        parts.append(
            select(
                row.user_id,
                literal(number).label("number"),
                level.label("level"),
            ).where(row.skill_id == skill, rule, row.user_id != search.user_id)
        )
    able = union_all(*parts).subquery("able")
    chance = func.uuid_hash_extended(able.c.user_id, seed)
    turn = func.row_number().over(partition_by=able.c.number, order_by=chance)
    fair = (
        select(able, people.c.time_zone, chance.label("chance"), turn.label("turn"))
        .join(people, people.c.id == able.c.user_id)
        .subquery("fair")
    )

    # A time zone gives away a place, so it counts only for people who show one.
    near = and_(
        or_(theirs.country_code.is_not(None), theirs.city.is_not(None)),
        fair.c.time_zone.in_(zones_near(search.me.time_zone, _hour(search.moment))),
    )
    mine = sorted(search.me.facts.languages)
    common = or_(*(theirs.languages.contains([{"code": code}]) for code in mine), literal(False))
    language = case((common, 0), (theirs.languages.is_(None), 1), else_=2)
    if not mine:
        language = case((true(), 1))
    inside = _inside(search)
    fits = (
        select(fair, near.label("near"), language.label("language"))
        .join(shown, theirs.user_id == fair.c.user_id)
        .where(*inside)
    )
    if not inside:
        fits = fits.where(fair.c.turn <= COMPARED)
    if search.hidden:
        fits = fits.where(fair.c.user_id.not_in(search.hidden))
    fit = fits.subquery("fit")
    best = (fit.c.language, fit.c.level, fit.c.chance)
    place = func.row_number().over(partition_by=(fit.c.number, fit.c.near), order_by=best)
    placed = select(fit, place.label("place")).subquery("placed")
    limit = case({number: most for number, most in enumerate(limits)}, value=placed.c.number)
    # Half is kept for people whose time zone is near.
    first = case((and_(placed.c.near, placed.c.place * 2 <= limit), 0), else_=1)
    order = (first, placed.c.language, placed.c.level, placed.c.chance)
    final = select(
        placed.c.number,
        placed.c.user_id,
        func.row_number().over(partition_by=placed.c.number, order_by=order).label("place"),
        func.count().over(partition_by=placed.c.number).label("total"),
        limit.label("most"),
    ).subquery("final")
    return select(final.c.number, final.c.user_id, final.c.total).where(
        final.c.place <= final.c.most
    )


def choose(
    session: Session, search: Search, wanted: list[tuple[uuid.UUID, list[Kind]]]
) -> tuple[dict[uuid.UUID, Someone], bool]:
    """Everyone the engine should look at, by public id, and whether anyone was left out."""
    groups = [(skill, kind) for skill, kinds in wanted for kind in kinds]
    limits = [
        min(MOST_FOR_A_SKILL, MOST // len(wanted)) // len(kinds)
        for _, kinds in wanted
        for _ in kinds
    ]
    rows = session.execute(_query(search, groups, limits)).all()
    limited = any(total > limits[number] for number, _, total in rows)
    monday = monday_of(search.moment)
    found = _read(session, search.people, {row.user_id for row in rows}, monday)
    return {someone.member.id: someone for someone in found.values()}, limited


def _hour(moment: datetime) -> datetime:
    return moment.replace(minute=0, second=0, microsecond=0)  # So that it can be remembered


def monday_of(moment: datetime) -> date:
    return date.fromisocalendar(*moment.isocalendar()[:2], 1)


def _read(
    session: Session, people: Select[uuid.UUID, str], ids: set[uuid.UUID], monday: date
) -> dict[uuid.UUID, Someone]:
    """What a search may use about these people, by account."""
    if not ids:
        return {}
    skills: dict[uuid.UUID, list[Any]] = {}
    row = DiscoverySkill
    for item in session.execute(
        select(
            row.user_id, row.skill_id, row.direction, row.level, row.target_level,
            row.study_together,
        ).where(row.user_id == any_of(ids))
    ):  # fmt: skip
        skills.setdefault(item.user_id, []).append(item)
    account = people.subquery("people")
    profile = DiscoveryProfile
    query = select(
        profile.user_id, profile.public_id, profile.usual_times, account.c.time_zone
    ).join(account, account.c.id == profile.user_id)
    facts = read_shown(session, ids)
    return {
        id_: describe(public_id, skills.get(id_, []), facts[id_], usual, zone, monday)
        for id_, public_id, usual, zone in session.execute(
            query.where(profile.user_id == any_of(ids))
        )
        if id_ in facts
    }


def describe(
    public_id: uuid.UUID,
    skills: list[Any],
    facts: Facts,
    usual_times: list[str],
    time_zone: str,
    monday: date,
    *,
    myself: bool = False,
) -> Someone:
    learns = [s for s in skills if s.direction == "learn"]
    # Without a place, the hours are left out: they would give the time zone away.
    known = myself or facts.has_place
    return Someone(
        member=Member(
            id=public_id,
            teaches={s.skill_id: s.level for s in skills if s.direction == "teach"},
            learns={s.skill_id: (s.level, s.target_level) for s in learns},
            week=usual_week(usual_times, time_zone, monday) if known else (),
        ),
        together=frozenset(s.skill_id for s in learns if s.study_together),
        facts=facts,
        usual_times=tuple(usual_times),
        time_zone=time_zone if known else "",
    )
