from rest_framework import filters, viewsets

from core.tenancy import TenantViewSetMixin
from users.permissions import CanManagePaymentSettings

from .models import PaymentMachine, PixAccount
from .serializers import PaymentMachineSerializer, PixAccountSerializer


class PixAccountViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = PixAccount.objects.all()
    serializer_class = PixAccountSerializer
    permission_classes = [CanManagePaymentSettings]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "bank_name", "pix_key", "holder_name"]
    ordering_fields = ["name", "is_default", "created_at"]
    ordering = ["-is_default", "name"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.query_params.get("include_inactive") == "true":
            return queryset
        return queryset.filter(is_active=True)

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.is_default = False
        instance.save(update_fields=["is_active", "is_default", "updated_at"])


class PaymentMachineViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = PaymentMachine.objects.prefetch_related("fees").all()
    serializer_class = PaymentMachineSerializer
    permission_classes = [CanManagePaymentSettings]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "acquirer"]
    ordering_fields = ["name", "is_default", "created_at"]
    ordering = ["-is_default", "name"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.query_params.get("include_inactive") == "true":
            return queryset
        return queryset.filter(is_active=True)

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.is_default = False
        instance.save(update_fields=["is_active", "is_default", "updated_at"])
