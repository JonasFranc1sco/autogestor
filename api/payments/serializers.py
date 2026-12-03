from decimal import Decimal
from django.db import transaction
from rest_framework import serializers

from core.tenancy import TenantPrimaryKeyRelatedField
from .models import (
    Payment,
    PaymentMachine,
    PaymentMachineFee,
    PaymentMethod,
    PixAccount,
)


class PixAccountSummarySerializer(serializers.ModelSerializer):
    key_type_label = serializers.CharField(source="get_key_type_display", read_only=True)

    class Meta:
        model = PixAccount
        fields = ["id", "name", "bank_name", "key_type", "key_type_label", "pix_key", "holder_name"]


class PixAccountSerializer(serializers.ModelSerializer):
    key_type_label = serializers.CharField(source="get_key_type_display", read_only=True)

    class Meta:
        model = PixAccount
        fields = [
            "id", "name", "bank_name", "key_type", "key_type_label",
            "pix_key", "holder_name", "is_default", "is_active",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "is_active", "created_at", "updated_at"]

    def validate_name(self, value):
        clean = value.strip()
        if not clean:
            raise serializers.ValidationError("Informe um nome para a conta PIX.")

        request = self.context.get("request")
        workshop = getattr(self.instance, "workshop", None) or (
            getattr(request.user, "workshop", None) if request and request.user.is_authenticated else None
        )
        if workshop is not None:
            qs = PixAccount.objects.filter(
                workshop=workshop,
                name__iexact=clean,
                is_active=True,
            )
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    "Já existe uma conta PIX cadastrada com este nome."
                )
        return clean

    def validate_pix_key(self, value):
        clean = value.strip()
        if not clean:
            raise serializers.ValidationError("Informe a chave PIX.")
        return clean


class PaymentMachineFeeSerializer(serializers.ModelSerializer):
    method_label = serializers.CharField(source="get_method_display", read_only=True)
    fee_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0.00"),
        max_value=Decimal("100.00"),
        default=Decimal("0.00"),
    )
    fee_fixed = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
    )

    class Meta:
        model = PaymentMachineFee
        fields = [
            "id", "method", "method_label", "installments",
            "fee_percentage", "fee_fixed",
        ]
        read_only_fields = ["id", "method_label"]

    def validate(self, attrs):
        method = attrs.get("method")
        installments = attrs.get("installments", 1)
        if installments < 1 or installments > 24:
            raise serializers.ValidationError(
                {"installments": "O número de parcelas deve estar entre 1 e 24."}
            )
        if method != PaymentMachineFee.FeeMethod.CREDIT and installments != 1:
            raise serializers.ValidationError(
                {"installments": "Apenas a modalidade Crédito permite parcelamento acima de 1x."}
            )
        return attrs


class PaymentMachineSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMachine
        fields = ["id", "name", "acquirer"]


class PaymentMachineSerializer(serializers.ModelSerializer):
    fees = PaymentMachineFeeSerializer(many=True, required=False)

    class Meta:
        model = PaymentMachine
        fields = [
            "id", "name", "acquirer", "is_default", "is_active",
            "fees", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "is_active", "created_at", "updated_at"]

    def validate_name(self, value):
        clean = value.strip()
        if not clean:
            raise serializers.ValidationError("Informe o nome da maquininha.")

        request = self.context.get("request")
        workshop = getattr(self.instance, "workshop", None) or (
            getattr(request.user, "workshop", None) if request and request.user.is_authenticated else None
        )
        if workshop is not None:
            qs = PaymentMachine.objects.filter(
                workshop=workshop,
                name__iexact=clean,
                is_active=True,
            )
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    "Já existe uma maquininha cadastrada com este nome."
                )
        return clean

    def validate_fees(self, value):
        seen = set()
        for item in value:
            key = (item["method"], item.get("installments", 1))
            if key in seen:
                raise serializers.ValidationError(
                    f"Taxa duplicada para {key[0]} em {key[1]}x."
                )
            seen.add(key)
        return value

    def _replace_fees(self, machine, fees_data):
        machine.fees.all().delete()
        if fees_data:
            PaymentMachineFee.objects.bulk_create([
                PaymentMachineFee(
                    machine=machine,
                    method=item["method"],
                    installments=item.get("installments", 1),
                    fee_percentage=item.get("fee_percentage", Decimal("0.00")),
                    fee_fixed=item.get("fee_fixed", Decimal("0.00")),
                )
                for item in fees_data
            ])

    @transaction.atomic
    def create(self, validated_data):
        fees_data = validated_data.pop("fees", [])
        machine = super().create(validated_data)
        self._replace_fees(machine, fees_data)
        return machine

    @transaction.atomic
    def update(self, instance, validated_data):
        fees_data = validated_data.pop("fees", None)
        machine = super().update(instance, validated_data)
        if fees_data is not None:
            self._replace_fees(machine, fees_data)
        return machine


class PaymentSerializer(serializers.ModelSerializer):
    method_label = serializers.CharField(source="get_method_display", read_only=True)
    created_by_name = serializers.CharField(
        source="created_by.full_name", read_only=True, default=None
    )
    machine = PaymentMachineSummarySerializer(read_only=True)
    machine_id = TenantPrimaryKeyRelatedField(
        queryset=PaymentMachine.objects.filter(is_active=True),
        write_only=True,
        source="machine",
        required=False,
        allow_null=True,
    )
    pix_account = PixAccountSummarySerializer(read_only=True)
    pix_account_id = TenantPrimaryKeyRelatedField(
        queryset=PixAccount.objects.filter(is_active=True),
        write_only=True,
        source="pix_account",
        required=False,
        allow_null=True,
    )
    installments = serializers.IntegerField(
        required=False,
        default=1,
        min_value=1,
        max_value=24,
    )
    installment_value = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )

    class Meta:
        model = Payment
        fields = [
            "id", "service_order", "sale", "method", "method_label",
            "machine", "machine_id",
            "pix_account", "pix_account_id",
            "installments", "installment_value",
            "amount", "fee_percentage", "fee_fixed", "fee_amount", "net_amount",
            "notes", "paid_at", "created_by_name", "created_at",
        ]
        read_only_fields = [
            "id", "service_order", "sale", "method_label",
            "installment_value",
            "fee_percentage", "fee_fixed", "fee_amount", "net_amount",
            "paid_at", "created_at", "created_by_name",
        ]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError(
                "O valor do pagamento deve ser maior que zero."
            )
        return value

    def validate(self, attrs):
        method = attrs.get("method")
        installments = attrs.get("installments", 1)
        machine = attrs.get("machine")
        pix_account = attrs.get("pix_account")

        if method != PaymentMethod.CREDIT and installments != 1:
            raise serializers.ValidationError(
                {"installments": "Apenas pagamentos no cartão de crédito podem ser parcelados."}
            )

        if machine is not None and method not in (
            PaymentMethod.CREDIT,
            PaymentMethod.DEBIT,
            PaymentMethod.PIX,
        ):
            raise serializers.ValidationError(
                {"machine_id": "Maquininha só pode ser vinculada a pagamentos em crédito, débito ou PIX."}
            )

        if pix_account is not None and method != PaymentMethod.PIX:
            raise serializers.ValidationError(
                {"pix_account_id": "Conta PIX só pode ser vinculada a pagamentos via PIX."}
            )

        if machine is not None and pix_account is not None:
            raise serializers.ValidationError(
                "Informe a conta PIX ou a maquininha (PIX QR Code), não ambos no mesmo pagamento."
            )

        return attrs
