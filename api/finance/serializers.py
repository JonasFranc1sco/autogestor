from django.utils import timezone
from rest_framework import serializers

from core.tenancy import TenantPrimaryKeyRelatedField
from payments.models import PixAccount

from .models import FinancialEntry


class FinancialEntrySerializer(serializers.ModelSerializer):
    entry_type_label = serializers.CharField(source="get_entry_type_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    payment_method_label = serializers.CharField(source="get_payment_method_display", read_only=True)
    pix_account_id = TenantPrimaryKeyRelatedField(
        queryset=PixAccount.objects.filter(is_active=True),
        write_only=True,
        source="pix_account",
        required=False,
        allow_null=True,
    )
    pix_account_name = serializers.CharField(
        source="pix_account.name", read_only=True, default=None
    )
    created_by_name = serializers.CharField(
        source="created_by.full_name", read_only=True, default=None
    )
    is_overdue = serializers.SerializerMethodField()

    class Meta:
        model = FinancialEntry
        fields = [
            "id", "entry_type", "entry_type_label",
            "category", "category_label",
            "status", "status_label",
            "description", "counterparty", "amount",
            "is_recurring", "due_date", "paid_at", "is_overdue",
            "payment_method", "payment_method_label",
            "pix_account", "pix_account_id", "pix_account_name",
            "notes", "created_by_name", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "entry_type_label", "category_label", "status_label",
            "payment_method_label", "pix_account", "pix_account_name",
            "is_overdue", "created_by_name", "created_at", "updated_at",
        ]

    def get_is_overdue(self, obj):
        return (
            obj.status == FinancialEntry.Status.PENDING
            and not obj.is_recurring
            and obj.due_date is not None
            and obj.due_date < timezone.localdate()
        )

    def validate(self, attrs):
        category = attrs.get("category", getattr(self.instance, "category", FinancialEntry.Category.OTHER))
        is_recurring = attrs.get(
            "is_recurring",
            getattr(self.instance, "is_recurring", category == FinancialEntry.Category.FIXED_EXPENSE),
        )
        if category == FinancialEntry.Category.FIXED_EXPENSE and "is_recurring" not in attrs and self.instance is None:
            is_recurring = True
            attrs["is_recurring"] = True

        due_date = attrs.get("due_date", getattr(self.instance, "due_date", None))
        if is_recurring:
            # Despesas fixas não exigem prazo de vencimento único
            attrs.setdefault("due_date", None)
        elif due_date is None:
            raise serializers.ValidationError(
                {"due_date": "Informe a data de vencimento (ou marque como fixa mensal)."}
            )
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            validated_data.setdefault("created_by", request.user)
        if validated_data.get("status") == FinancialEntry.Status.PAID and not validated_data.get("paid_at"):
            validated_data["paid_at"] = timezone.now()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        new_status = validated_data.get("status", instance.status)
        if new_status == FinancialEntry.Status.PAID and not instance.paid_at and not validated_data.get("paid_at"):
            validated_data["paid_at"] = timezone.now()
        elif new_status == FinancialEntry.Status.PENDING:
            validated_data["paid_at"] = None
        return super().update(instance, validated_data)
