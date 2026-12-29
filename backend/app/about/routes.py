"""What people say about themselves: studies, languages and portrait."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.about import lists, service
from app.about import schemas as s
from app.about.service import MyProfile
from app.db import Db
from app.deps import CurrentUser
from app.ratelimit import LIMITS, by_address

router = APIRouter()

# Anyone can add to a list that everyone sees. A whole class can share one address.
LIMITS["institution_address"] = (60, timedelta(hours=1))


def _named(choices: dict[str, str]) -> list[s.Named]:
    return [s.Named(code=code, name=name) for code, name in choices.items()]


def _by_name(choices: dict[str, str]) -> list[s.Named]:
    return sorted(_named(choices), key=lambda item: item.name)


LISTS = s.ListsOut(
    departments=_named(lists.DEPARTMENTS),
    languages=_by_name(lists.LANGUAGES),
    countries=_by_name(lists.COUNTRIES),
    interests=_by_name(lists.INTERESTS),
    study_styles=_named(lists.STUDY_STYLES),
    portraits=lists.PORTRAITS,
    usual_times=_named(lists.USUAL_TIMES),
)


@router.get("/lists", tags=["service"])
def get_lists(response: Response) -> s.ListsOut:
    """Every fixed choice for a profile. It changes only with a new version."""
    response.headers["Cache-Control"] = "public, max-age=3600"
    return LISTS


@router.get("/institutions", tags=["accounts"])
def find_institutions(
    user: CurrentUser,
    db: Db,
    query: Annotated[str, Query(max_length=100, pattern=r"^[^\x00-\x1f\x7f]*$")] = "",
) -> s.InstitutionsOut:
    """At most ten. Nobody checks who studies where."""
    found = service.find_institutions(db, query)
    return s.InstitutionsOut(items=[s.InstitutionOut.model_validate(row) for row in found])


@router.post(
    "/institutions", tags=["accounts"], dependencies=[Depends(by_address("institution_address"))]
)
def add_institution(body: s.InstitutionIn, user: CurrentUser, db: Db) -> s.InstitutionOut:
    """Add a missing one. If it is on the list already, that one is returned."""
    return s.InstitutionOut.model_validate(service.add_institution(db, user, **body.model_dump()))


def _profile(user: CurrentUser, mine: MyProfile) -> s.LearnerProfileOut:
    row = mine.row
    return s.LearnerProfileOut.model_validate(
        {
            "institution": mine.institution and s.InstitutionOut.model_validate(mine.institution),
            "portrait": user.portrait,
            **{
                name: getattr(row, name)
                for name in s.LearnerProfileOut.model_fields
                if name not in {"institution", "portrait"}
            },
        }
    )


@router.get("/me/learner-profile", tags=["accounts"])
def get_learner_profile(user: CurrentUser, db: Db) -> s.LearnerProfileOut:
    return _profile(user, service.get_profile(db, user))


@router.put("/me/learner-profile", tags=["accounts"])
def replace_learner_profile(
    body: s.LearnerProfileIn, user: CurrentUser, db: Db
) -> s.LearnerProfileOut:
    """Replace all of it. Every field is optional, and one that is left out is cleared."""
    values = body.model_dump(exclude={"portrait"})
    return _profile(user, service.replace_profile(db, user, body.portrait, values))
