import pytest

from pulso.reports.submission import InvalidSubmission, parse_submission, valid_key


def errors(**data: str) -> dict[str, str]:
    with pytest.raises(InvalidSubmission) as caught:
        parse_submission(data)
    return caught.value.errors


@pytest.mark.parametrize("story", ["", "   ", "\n\t\r\n", "\u200b\u200b", "\ufeff "])
def test_story_must_be_useful(story: str) -> None:
    assert "story" in errors(story=story)


def test_browser_line_breaks_count_once() -> None:
    # El navegador cuenta un salto; el formulario envía dos caracteres.
    text = "\r\n".join(["a" * 299, "b" * 300])
    assert len(parse_submission({"story": text}).story) == 600


def test_limits() -> None:
    assert "601" in errors(story="a" * 601)["story"]
    assert set(errors(story="a", alias="b" * 61, place="c" * 181)) == {"alias", "place"}


def test_normalizes_equivalent_text() -> None:
    composed = parse_submission({"story": "Inundación"})
    decomposed = parse_submission({"story": " Inundacio\u0301n "})
    assert composed.canonical() == decomposed.canonical()


@pytest.mark.parametrize("bad", ["a\x00b", "a\x1bb", "a\u202eb"])
def test_rejects_control_characters(bad: str) -> None:
    assert "story" in errors(story=bad)


def test_rejects_unknown_fields() -> None:
    assert "form" in errors(story="a", status="closed")


@pytest.mark.parametrize(
    ("lat", "lon", "acc"),
    [
        ("91", "0", "5"),
        ("0", "181", "5"),
        ("NaN", "0", "5"),
        ("Infinity", "0", "5"),
        ("1", "", "5"),
        ("1", "1", ""),
        ("1", "1", "-1"),
        ("x", "1", "1"),
        ("1", "1", "1e9"),
    ],
)
def test_rejects_bad_location(lat: str, lon: str, acc: str) -> None:
    assert "location" in errors(story="a", latitude=lat, longitude=lon, accuracy=acc)


def test_location_is_rounded() -> None:
    result = parse_submission(
        {"story": "a", "latitude": "-0.1806532", "longitude": "-78.4678382", "accuracy": "12.2"}
    )
    assert (str(result.latitude), str(result.longitude), result.accuracy_m) == (
        "-0.18065",
        "-78.46784",
        13,
    )


def test_key_format() -> None:
    assert valid_key("a" * 43)
    assert not valid_key("corta")
    assert not valid_key("a" * 42 + "!")
    assert not valid_key("a" * 43 + "\n")
