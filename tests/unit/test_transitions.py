import pytest

from pulso.review import transitions as t

OWNER = t.Actor(id=1, operator=True, supervisor=False)
OTHER = t.Actor(id=2, operator=True, supervisor=False)
BOSS = t.Actor(id=3, operator=False, supervisor=True)
NOBODY = t.Actor(id=4, operator=False, supervisor=False)


def case(status: str, assignee: int | None = 1) -> t.CaseState:
    return t.CaseState(status, assignee)


def test_happy_path() -> None:
    assert t.take(OWNER, case("new", None)) == "in_review"
    assert t.prioritize(OWNER, case("in_review"), "high") == "in_review"
    assert t.refer(OWNER, case("in_review")) == "referred"
    assert t.close(OWNER, case("referred"), "referral_done") == "closed"
    assert t.reopen(BOSS, case("closed"), "new_information") == "in_review"


@pytest.mark.parametrize("status", ["new", "in_review", "referred", "closed"])
def test_cannot_take_owned_case(status: str) -> None:
    with pytest.raises(t.TransitionDenied):
        t.take(OTHER, case(status))


@pytest.mark.parametrize(("actor", "status"), [(a, "in_review") for a in (OTHER, BOSS, NOBODY)])
def test_only_owner_works_the_case(actor: t.Actor, status: str) -> None:
    for attempt in (
        lambda: t.refer(actor, case(status)),
        lambda: t.close(actor, case(status), "duplicate"),
        lambda: t.prioritize(actor, case(status), "low"),
    ):
        with pytest.raises(t.PermissionDenied):
            attempt()


def test_close_reasons_depend_on_status() -> None:
    allowed = {
        (status, reason)
        for status in ("new", "in_review", "referred", "closed")
        for reason in t.CloseReason
        if reason in t.CLOSE_REASONS.get(status, ())
    }
    assert allowed == {
        ("in_review", "duplicate"),
        ("in_review", "insufficient"),
        ("in_review", "discarded"),
        ("referred", "referral_done"),
    }
    with pytest.raises(t.TransitionDenied):
        t.close(OWNER, case("in_review"), "inventado")


def test_supervisor_only_actions() -> None:
    with pytest.raises(t.PermissionDenied):
        t.reopen(OWNER, case("closed"), "quality_review")
    with pytest.raises(t.PermissionDenied):
        t.reassign(OWNER, case("in_review"), OTHER)
    assert t.reassign(BOSS, case("new", None), OTHER) == "in_review"
    with pytest.raises(t.TransitionDenied):
        t.reassign(BOSS, case("in_review"), NOBODY)


def test_photo_visibility() -> None:
    state = case("in_review")
    assert t.can_view_photo(OWNER, state)
    assert t.can_view_photo(BOSS, state)
    assert not t.can_view_photo(OTHER, state)
    assert not t.can_view_photo(NOBODY, state)
