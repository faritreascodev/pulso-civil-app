import json
import logging
import sys
from ipaddress import ip_network
from typing import Any

import pytest
from django.test import RequestFactory

from pulso.core.crypto import group_code, normalize_code, random_code
from pulso.core.logs import SafeJsonFormatter
from pulso.core.network import client_origin
from pulso.review.referral import possible_personal_data


def test_receipt_code_entropy_and_format() -> None:
    codes = {random_code(12) for _ in range(500)}
    assert len(codes) == 500
    assert all(len(c) == 20 for c in codes)
    code = codes.pop()
    assert normalize_code(group_code(code).lower()) == code


def origin(remote: str, forwarded: str = "") -> str:
    request = RequestFactory().get("/", REMOTE_ADDR=remote, HTTP_X_FORWARDED_FOR=forwarded)
    return client_origin(request)


def test_forwarded_header_ignored_without_known_proxy(settings: Any) -> None:
    settings.TRUSTED_PROXY_NETWORKS = []
    assert origin("203.0.113.9", "1.1.1.1") == "203.0.113.9"


def test_forwarded_header_from_known_proxy(settings: Any) -> None:
    settings.TRUSTED_PROXY_NETWORKS = [ip_network("10.0.0.0/8")]
    # El primer valor lo escribe el cliente: no se le cree.
    assert origin("10.0.0.1", "6.6.6.6, 203.0.113.9, 10.0.0.2") == "203.0.113.9"
    assert origin("203.0.113.5", "6.6.6.6") == "203.0.113.5"
    assert origin("10.0.0.1", "basura") == "invalid"


def test_ipv6_grouped_by_network(settings: Any) -> None:
    settings.TRUSTED_PROXY_NETWORKS = []
    assert origin("2001:db8:1:2:3::1") == origin("2001:db8:1:2:ffff::9")


def test_logs_never_include_interpolated_text() -> None:
    formatter = SafeJsonFormatter()
    try:
        raise ValueError("Failing row contains (RELATOSECRETO)")
    except ValueError:
        record = logging.LogRecord(
            "django.request", 40, "f", 1, "%s: %s", ("Error", "/panel/uuid"), sys.exc_info()
        )
    line = formatter.format(record)
    assert "RELATOSECRETO" not in line
    assert "/panel" not in line
    assert json.loads(line)["exception"] == "ValueError"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("llama al 099 123 4567", "099 123 4567"),
        ("escribe a ana@example.test", "ana@example.test"),
        ("punto -0.18065, -78.46784", "-0.18065, -78.46784"),
        ("lo contó Vecina del 4", "Vecina del 4"),
    ],
)
def test_personal_data_hints(text: str, expected: str) -> None:
    assert expected in possible_personal_data(text, alias="Vecina del 4")


def test_no_false_alarm_on_plain_text() -> None:
    assert possible_personal_data("Hay 3 personas en la calle 12") == []
