from rest_framework.permissions import BasePermission, SAFE_METHODS
from users.models import Role


class CanManageFiscalConfig(BasePermission):
    """Configuração fiscal e Certificado A1: apenas Admin e Gerente."""

    def has_permission(self, request, view):  # type: ignore[override]
        return (
            request.user.is_authenticated
            and request.user.role in (Role.ADMIN, Role.MANAGER)
        )


class CanManageFiscalDocuments(BasePermission):
    """Documentos fiscais:
    - Leitura, emissão e consulta (sync): Admin, Gerente e Atendente.
    - Cancelamento e exclusão: apenas Admin e Gerente.
    - Mecânico: sem acesso.
    """

    def has_permission(self, request, view):  # type: ignore[override]
        if not request.user.is_authenticated:
            return False

        action = getattr(view, "action", None)
        if request.method == "DELETE" or action == "cancel":
            return request.user.role in (Role.ADMIN, Role.MANAGER)

        if request.method in SAFE_METHODS:
            return request.user.role in (Role.ADMIN, Role.MANAGER, Role.ATTENDANT)

        return request.user.role in (Role.ADMIN, Role.MANAGER, Role.ATTENDANT)
