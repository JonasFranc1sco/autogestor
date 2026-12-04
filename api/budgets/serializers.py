from rest_framework import serializers

from clients.models import Client
from core.tenancy import TenantPrimaryKeyRelatedField
from vehicles.models import Vehicle

from .models import Budget


class BudgetSerializer(serializers.ModelSerializer):
    client_id = TenantPrimaryKeyRelatedField(
        queryset=Client.objects.filter(is_active=True),
        write_only=True,
        source="client",
        required=False,
        allow_null=True,
    )
    vehicle_id = TenantPrimaryKeyRelatedField(
        queryset=Vehicle.objects.filter(is_active=True),
        write_only=True,
        source="vehicle",
        required=False,
        allow_null=True,
    )
    display_client_name = serializers.CharField(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    created_by_name = serializers.CharField(
        source="created_by.full_name", read_only=True, default=None
    )

    class Meta:
        model = Budget
        fields = [
            "id", "number",
            "client", "client_id", "client_name", "display_client_name",
            "vehicle", "vehicle_id", "vehicle_label",
            "status", "status_label", "rejection_reason",
            "total_price", "notes", "decided_at",
            "created_by_name", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "number", "client", "vehicle", "display_client_name",
            "status_label", "decided_at", "created_by_name", "created_at", "updated_at",
        ]

    def validate(self, attrs):
        status_val = attrs.get("status", getattr(self.instance, "status", Budget.Status.PENDING))
        reason = attrs.get("rejection_reason", getattr(self.instance, "rejection_reason", None))
        if status_val == Budget.Status.REJECTED and not (reason or "").strip():
            raise serializers.ValidationError(
                {"rejection_reason": "Informe o motivo da recusa do orçamento."}
            )
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            validated_data.setdefault("created_by", request.user)
        return super().create(validated_data)
