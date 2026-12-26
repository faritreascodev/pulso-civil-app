import uuid
from typing import ClassVar

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models


class UserManager(BaseUserManager["User"]):
    def create_user(self, email: str, password: str | None = None, **extra: object) -> "User":
        user = self.model(email=email.strip().lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def get_by_natural_key(self, username: str | None) -> "User":
        return self.get(email=(username or "").strip().lower())


class User(AbstractBaseUser):
    """Identidad individual del personal. Los permisos son explícitos y nacen denegados."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField("correo", unique=True)
    full_name = models.CharField("nombre", max_length=120)
    is_active = models.BooleanField(default=True)
    is_operator = models.BooleanField("operador", default=False)
    is_supervisor = models.BooleanField("supervisor", default=False)
    is_account_admin = models.BooleanField("administrador de cuentas", default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects: ClassVar[UserManager] = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = ["full_name"]

    class Meta:
        ordering = ["full_name"]

    def __str__(self) -> str:
        return self.full_name

    @property
    def can_view_cases(self) -> bool:
        return self.is_active and (self.is_operator or self.is_supervisor)

    @property
    def role_names(self) -> list[str]:
        roles = []
        if self.is_operator:
            roles.append("Operador")
        if self.is_supervisor:
            roles.append("Supervisor")
        if self.is_account_admin:
            roles.append("Administrador de cuentas")
        return roles


class ActivationCode(models.Model):
    """Código de un solo uso para activar o recuperar una cuenta. Solo se guarda su HMAC."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="activation")
    code_hash = models.CharField(max_length=64)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return "código de activación"
