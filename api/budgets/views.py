from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from core.tenancy import TenantViewSetMixin
from users.permissions import CanManageSales

from .models import Budget
from .serializers import BudgetSerializer


class BudgetViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = Budget.objects.select_related("client", "vehicle", "created_by").all()
    serializer_class = BudgetSerializer
    permission_classes = [CanManageSales]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["status", "client"]
    search_fields = ["number", "client__name", "client_name", "vehicle_label", "rejection_reason"]
    ordering_fields = ["created_at", "number", "total_price", "status"]
    ordering = ["-created_at"]

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        budget = self.get_object()
        budget.status = Budget.Status.APPROVED
        budget.rejection_reason = None
        budget.decided_at = timezone.now()
        budget.save(update_fields=["status", "rejection_reason", "decided_at", "updated_at"])
        return Response(self.get_serializer(budget).data)

    @action(detail=True, methods=["post"], url_path="reject")
    def reject(self, request, pk=None):
        budget = self.get_object()
        reason = (request.data.get("rejection_reason") or "").strip()
        if not reason:
            return Response(
                {"rejection_reason": ["Informe o motivo da recusa do orçamento."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        budget.status = Budget.Status.REJECTED
        budget.rejection_reason = reason[:255]
        budget.decided_at = timezone.now()
        budget.save(update_fields=["status", "rejection_reason", "decided_at", "updated_at"])
        return Response(self.get_serializer(budget).data)
