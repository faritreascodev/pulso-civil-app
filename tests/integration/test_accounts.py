import re
from typing import Any

import pytest
from django.core import mail
from django.test import Client
from django_otp.oath import totp
from django_otp.plugins.otp_totp.models import TOTPDevice

from pulso.accounts import use_cases
from pulso.accounts.models import ActivationCode, User
from pulso.review.models import AuditEvent
from tests.conftest import PASSWORD, signed_in

pytestmark = pytest.mark.django_db


def current_token(user: User) -> str:
    return f"{totp(user.totpdevice_set.get().bin_key):06d}"


def login(client: Client, user: User, token: str) -> Any:
    client.post("/cuenta/ingresar", {"email": user.email, "password": PASSWORD})
    return client.post("/cuenta/verificar", {"token": token})


def test_invitation_to_first_login(account_admin: Any) -> None:
    admin = signed_in(account_admin)
    page = admin.post(
        "/cuentas/invitar",
        {"email": "Nueva@example.test", "full_name": "Persona Nueva", "roles": ["operator"]},
    ).content.decode()
    code = re.search(r'id="activation-code">([^<]+)<', page)
    assert code
    user = User.objects.get(email="nueva@example.test")
    assert user.role_names == ["Operador"]
    assert code[1] not in mail.outbox[-1].body
    assert code[1].replace("-", "") not in str(ActivationCode.objects.values())

    client = Client()
    data = {
        "email": user.email,
        "code": code[1].lower(),
        "password": PASSWORD,
        "password_again": PASSWORD,
    }
    weak = {**data, "password": "123", "password_again": "123"}
    assert client.post("/cuenta/activar", weak).status_code == 422
    assert client.post("/cuenta/activar", data)["Location"] == "/cuenta/activar/segundo-factor"
    assert client.get("/panel").status_code == 303  # Todavía sin segundo factor.
    assert "<svg" in client.get("/cuenta/activar/segundo-factor").content.decode()
    assert client.post("/cuenta/activar/segundo-factor", {"token": "000000"}).status_code == 422
    TOTPDevice.objects.update(throttling_failure_count=0, throttling_failure_timestamp=None)
    done = client.post("/cuenta/activar/segundo-factor", {"token": current_token(user)})
    assert len(re.findall(r"<li>[a-z2-7]{4}-[a-z2-7]{4}</li>", done.content.decode())) == 10
    assert client.get("/panel").status_code == 200
    assert Client().post("/cuenta/activar", data).status_code == 422  # Un solo uso.


def test_password_alone_opens_nothing(operator: Any) -> None:
    client = Client()
    response = client.post("/cuenta/ingresar", {"email": operator.email, "password": PASSWORD})
    assert response["Location"] == "/cuenta/verificar"
    assert "_auth_user_id" not in client.session
    assert client.get("/panel").status_code == 303


def test_login_rotates_session_and_token_is_single_use(operator: Any) -> None:
    client = Client()
    client.post("/reportes", {"story": "a"})
    client.post("/cuenta/ingresar", {"email": operator.email, "password": PASSWORD})
    before = client.session.session_key
    token = current_token(operator)
    assert client.post("/cuenta/verificar", {"token": token})["Location"] == "/panel"
    assert client.session.session_key != before
    assert login(Client(), operator, token).status_code == 422


def test_recovery_code_works_once(operator: Any) -> None:
    code = use_cases.new_recovery_codes(operator)[0]
    assert login(Client(), operator, code.upper()).status_code == 303
    assert login(Client(), operator, code).status_code == 422


def test_same_answer_for_unknown_account(operator: Any) -> None:
    def text(email: str) -> str:
        body = Client().post("/cuenta/ingresar", {"email": email, "password": "mala"})
        assert body.status_code == 422
        return re.findall(r'role="alert".*?</div>', body.content.decode(), re.S)[0]

    assert text(operator.email) == text("nadie@example.test")


def test_login_attempts_are_limited(operator: Any, settings: Any) -> None:
    settings.RATE_LOGIN_PER_ACCOUNT = 3
    settings.RATE_WINDOW_SECONDS = 86400
    data = {"email": operator.email, "password": "mala"}
    codes = [Client().post("/cuenta/ingresar", data).status_code for _ in range(4)]
    assert codes == [422, 422, 422, 429]


def test_open_redirect_blocked(operator: Any) -> None:
    client = Client()
    data = {"email": operator.email, "password": PASSWORD, "next": "https://malo.test/"}
    client.post("/cuenta/ingresar", data)
    response = client.post("/cuenta/verificar", {"token": current_token(operator)})
    assert response["Location"] == "/panel"


def test_reset_closes_sessions_and_second_factor(operator: Any, account_admin: Any) -> None:
    client = signed_in(operator)
    page = signed_in(account_admin).post(f"/cuentas/{operator.pk}", {"action": "reset"})
    assert "activation-code" in page.content.decode()
    assert client.get("/panel").status_code == 303
    operator.refresh_from_db()
    assert not operator.has_usable_password()
    assert not use_cases.has_second_factor(operator)


def test_admin_cannot_change_self_nor_vanish(account_admin: Any, make_user: Any) -> None:
    admin = signed_in(account_admin)
    for data in (
        {"action": "disable"},
        {"action": "reset"},
        {"action": "roles", "roles": "operator"},
    ):
        assert admin.post(f"/cuentas/{account_admin.pk}", data).status_code == 422
    other = make_user("Otra", is_account_admin=True)
    use_cases.set_active(other, account_admin, False)
    with pytest.raises(use_cases.AccountError):
        use_cases.set_active(account_admin, other, False)


def test_admin_without_case_role_lands_on_accounts(account_admin: Any) -> None:
    client = Client()
    response = login(client, account_admin, current_token(account_admin))
    assert response["Location"] == "/cuentas"
    assert AuditEvent.objects.filter(action="login", actor=account_admin).exists()


def test_logout_clears_browser_cache(operator: Any) -> None:
    client = signed_in(operator)
    response = client.post("/cuenta/salir")
    assert response["Clear-Site-Data"] == '"cache"'
    assert client.get("/panel").status_code == 303
    assert client.get("/cuenta/salir").status_code == 405
