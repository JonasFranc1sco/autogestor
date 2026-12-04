from datetime import date, datetime

from django.utils import timezone
from rest_framework import serializers

from core.tenancy import TenantPrimaryKeyRelatedField
from payments.models import PaymentMethod, PixAccount

from .models import FinancialEntry, FinancialEntryPayment


def parse_reference_month(raw_value, *, fallback: date | None = None) -> date:
    """Converte 'YYYY-MM', 'YYYY-MM-DD' ou date para o 1º dia do mês."""
    if raw_value is None or raw_value == "":
        base = fallback or timezone.localdate()
        return base.replace(day=1)
    if isinstance(raw_value, datetime):
        return raw_value.date().replace(day=1)
    if isinstance(raw_value, date):
        return raw_value.replace(day=1)
    raw = str(raw_value).strip()
    for fmt in ("%Y-%m", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw, fmt).date().replace(day=1)
        except ValueError:
            continue
    raise ValueError("Mês de referência inválido. Use YYYY-MM.")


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
    reference_month = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    class Meta:
        model = FinancialEntry
        fields = [
            "id", "entry_type", "entry_type_label",
            "category", "category_label",
            "status", "status_label",
            "description", "counterparty", "amount",
            "is_recurring", "due_date", "paid_at", "is_overdue",
            "reference_month",
            "payment_method", "payment_method_label",
            "pix_account", "pix_account_id", "pix_account_name",
            "notes", "created_by_name", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "entry_type_label", "category_label", "status_label",
            "payment_method_label", "pix_account", "pix_account_name",
            "is_overdue", "created_by_name", "created_at", "updated_at",
        ]

    def _context_reference_month(self) -> date:
        ref = self.context.get("reference_month")
        if isinstance(ref, date):
            return ref.replace(day=1)
        return timezone.localdate().replace(day=1)

    def _get_ref_payment(self, obj: FinancialEntry, ref_month: date) -> FinancialEntryPayment | None:
        prefetched = getattr(obj, "ref_month_payments", None)
        if prefetched is not None:
            for p in prefetched:
                if p.reference_month == ref_month:
                    return p
            return None
        return (
            obj.monthly_payments.filter(reference_month=ref_month)
            .select_related("pix_account")
            .first()
        )

    def get_is_overdue(self, obj):
        return (
            obj.status == FinancialEntry.Status.PENDING
            and not obj.is_recurring
            and obj.due_date is not None
            and obj.due_date < timezone.localdate()
        )

    def validate_reference_month(self, value):
        if value in (None, ""):
            return None
        try:
            return parse_reference_month(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc))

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
            attrs["due_date"] = None
        elif due_date is None:
            raise serializers.ValidationError(
                {"due_date": "Informe a data de vencimento (ou marque como fixa mensal)."}
            )
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        user = request.user if request is not None and request.user.is_authenticated else None
        if user is not None:
            validated_data.setdefault("created_by", user)

        ref_month = validated_data.pop("reference_month", None) or self._context_reference_month()
        is_recurring = validated_data.get("is_recurring", False)

        if is_recurring:
            desired_status = validated_data.get("status", FinancialEntry.Status.PENDING)
            paid_at = validated_data.pop("paid_at", None)
            if desired_status == FinancialEntry.Status.PAID:
                validated_data["status"] = FinancialEntry.Status.PENDING
                validated_data["paid_at"] = None
                entry = super().create(validated_data)
                payment = FinancialEntryPayment.objects.create(
                    entry=entry,
                    reference_month=ref_month,
                    amount=entry.amount,
                    paid_at=paid_at or timezone.now(),
                    payment_method=entry.payment_method,
                    pix_account=entry.pix_account,
                    paid_by=user,
                )
                entry.ref_month_payments = [payment]
            else:
                validated_data["paid_at"] = None
                entry = super().create(validated_data)
                entry.ref_month_payments = []
            entry._ref_month_override = ref_month
            return entry

        if validated_data.get("status") == FinancialEntry.Status.PAID and not validated_data.get("paid_at"):
            validated_data["paid_at"] = timezone.now()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        request = self.context.get("request")
        user = request.user if request is not None and request.user.is_authenticated else None

        ref_month = validated_data.pop("reference_month", None) or self._context_reference_month()
        was_recurring = instance.is_recurring
        is_recurring = validated_data.get("is_recurring", was_recurring)

        if is_recurring:
            status_sent = "status" in validated_data
            desired_status = validated_data.pop("status", None)
            paid_at_sent = validated_data.pop("paid_at", None)

            if not was_recurring and not status_sent and instance.status == FinancialEntry.Status.PAID:
                desired_status = FinancialEntry.Status.PAID
                paid_at_sent = paid_at_sent or instance.paid_at

            if desired_status == FinancialEntry.Status.CANCELLED:
                validated_data["status"] = FinancialEntry.Status.CANCELLED
                validated_data["paid_at"] = None
            else:
                validated_data["status"] = FinancialEntry.Status.PENDING
                validated_data["paid_at"] = None

            entry = super().update(instance, validated_data)

            if desired_status == FinancialEntry.Status.PAID:
                existing = entry.monthly_payments.filter(reference_month=ref_month).first()
                if existing is not None:
                    existing.amount = entry.amount
                    existing.payment_method = entry.payment_method
                    existing.pix_account = entry.pix_account
                    if paid_at_sent is not None:
                        existing.paid_at = paid_at_sent
                    existing.save(
                        update_fields=["amount", "payment_method", "pix_account", "paid_at", "updated_at"]
                    )
                    payment = existing
                else:
                    payment = FinancialEntryPayment.objects.create(
                        entry=entry,
                        reference_month=ref_month,
                        amount=entry.amount,
                        paid_at=paid_at_sent or timezone.now(),
                        payment_method=entry.payment_method,
                        pix_account=entry.pix_account,
                        paid_by=user,
                    )
                entry.ref_month_payments = [payment]
            elif status_sent and desired_status == FinancialEntry.Status.PENDING:
                entry.monthly_payments.filter(reference_month=ref_month).delete()
                entry.ref_month_payments = []
            elif not status_sent:
                existing = entry.monthly_payments.filter(reference_month=ref_month).first()
                if existing is not None:
                    existing.amount = entry.amount
                    existing.payment_method = entry.payment_method
                    existing.pix_account = entry.pix_account
                    existing.save(
                        update_fields=["amount", "payment_method", "pix_account", "updated_at"]
                    )
                    entry.ref_month_payments = [existing]
                else:
                    entry.ref_month_payments = []
            else:
                entry.ref_month_payments = []

            entry._ref_month_override = ref_month
            return entry

        new_status = validated_data.get("status", instance.status)
        if new_status == FinancialEntry.Status.PAID and not instance.paid_at and not validated_data.get("paid_at"):
            validated_data["paid_at"] = timezone.now()
        elif new_status == FinancialEntry.Status.PENDING:
            validated_data["paid_at"] = None
        return super().update(instance, validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        ref_month = getattr(instance, "_ref_month_override", None) or self._context_reference_month()
        data["base_amount"] = f"{instance.amount:.2f}"

        if instance.is_recurring:
            data["reference_month"] = ref_month.strftime("%Y-%m")
            if instance.status != FinancialEntry.Status.CANCELLED:
                payment = self._get_ref_payment(instance, ref_month)
                if payment is not None:
                    data["status"] = FinancialEntry.Status.PAID
                    data["status_label"] = FinancialEntry.Status.PAID.label
                    data["paid_at"] = serializers.DateTimeField().to_representation(payment.paid_at)
                    data["amount"] = f"{payment.amount:.2f}"
                    effective_pm = payment.payment_method or instance.payment_method
                    data["payment_method"] = effective_pm
                    data["payment_method_label"] = (
                        PaymentMethod(effective_pm).label if effective_pm else None
                    )
                    effective_pix = payment.pix_account or instance.pix_account
                    data["pix_account"] = str(effective_pix.id) if effective_pix else None
                    data["pix_account_name"] = effective_pix.name if effective_pix else None
                else:
                    data["status"] = FinancialEntry.Status.PENDING
                    data["status_label"] = FinancialEntry.Status.PENDING.label
                    data["paid_at"] = None
        else:
            data["reference_month"] = (
                instance.due_date.strftime("%Y-%m") if instance.due_date else None
            )
        return data
