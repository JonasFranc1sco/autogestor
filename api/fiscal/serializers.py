from django.utils import timezone
from rest_framework import serializers

from fiscal.models import (
    FiscalDocument,
    FiscalDocumentType,
    WorkshopFiscalConfig,
)


class WorkshopFiscalConfigSerializer(serializers.ModelSerializer):
    has_csc_token = serializers.SerializerMethodField()
    has_certificate = serializers.SerializerMethodField()
    certificate_valid = serializers.SerializerMethodField()
    workshop_cnpj = serializers.CharField(source="workshop.cnpj", read_only=True)
    workshop_has_address = serializers.SerializerMethodField()

    class Meta:
        model = WorkshopFiscalConfig
        fields = [
            "id",
            "is_enabled",
            "environment",
            "provider",
            "nfe_provider",
            "nfce_provider",
            "nfse_provider",
            "legal_name",
            "trade_name",
            "state_registration",
            "municipal_registration",
            "cnae",
            "tax_regime",
            "nfe_series",
            "nfe_next_number",
            "nfce_series",
            "nfce_next_number",
            "nfse_rps_series",
            "nfse_next_rps_number",
            "csc_id",
            "csc_token",
            "has_csc_token",
            "certificate_filename",
            "certificate_subject",
            "certificate_expires_at",
            "certificate_uploaded_at",
            "has_certificate",
            "certificate_valid",
            "provider_company_synced",
            "workshop_cnpj",
            "workshop_has_address",
            "updated_at",
        ]
        extra_kwargs = {
            "csc_token": {"write_only": True, "required": False, "allow_blank": True, "allow_null": True},
        }
        read_only_fields = [
            "id",
            "has_csc_token",
            "certificate_filename",
            "certificate_subject",
            "certificate_expires_at",
            "certificate_uploaded_at",
            "has_certificate",
            "certificate_valid",
            "provider_company_synced",
            "workshop_cnpj",
            "workshop_has_address",
            "updated_at",
        ]

    def get_has_csc_token(self, obj) -> bool:
        return bool((obj.csc_token or "").strip())

    def get_has_certificate(self, obj) -> bool:
        return bool(obj.certificate_expires_at)

    def get_certificate_valid(self, obj) -> bool:
        return bool(obj.certificate_expires_at and obj.certificate_expires_at > timezone.now())

    def get_workshop_has_address(self, obj) -> bool:
        return obj.workshop.address_id is not None

    def update(self, instance, validated_data):
        # Se csc_token vier vazio/None no PATCH/PUT, preserva o token atual se já existir
        if "csc_token" in validated_data and not (validated_data["csc_token"] or "").strip():
            validated_data.pop("csc_token")
        return super().update(instance, validated_data)


class CertificateUploadSerializer(serializers.Serializer):
    certificate = serializers.FileField()
    password = serializers.CharField(write_only=True, min_length=1, max_length=128)

    ALLOWED_EXTENSIONS = (".pfx", ".p12")
    MAX_SIZE = 2 * 1024 * 1024  # 2 MB

    def validate_certificate(self, value):
        name_lower = (value.name or "").lower()
        if not name_lower.endswith(self.ALLOWED_EXTENSIONS):
            raise serializers.ValidationError("Envie um arquivo de Certificado Digital A1 (.pfx ou .p12).")
        if value.size > self.MAX_SIZE:
            raise serializers.ValidationError("O certificado deve ter no máximo 2 MB.")
        return value


class FiscalDocumentSerializer(serializers.ModelSerializer):
    client_name = serializers.CharField(source="client.name", read_only=True, default=None)
    service_order_number = serializers.IntegerField(source="service_order.number", read_only=True, default=None)
    sale_number = serializers.IntegerField(source="sale.number", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)

    class Meta:
        model = FiscalDocument
        fields = [
            "id",
            "document_type",
            "status",
            "environment",
            "provider",
            "provider_reference",
            "service_order",
            "service_order_number",
            "sale",
            "sale_number",
            "client",
            "client_name",
            "number",
            "series",
            "access_key",
            "protocol",
            "verification_code",
            "total_amount",
            "issued_at",
            "cancelled_at",
            "cancellation_reason",
            "error_message",
            "created_by",
            "created_by_name",
            "created_at",
            "updated_at",
        ]


class FiscalEmitSerializer(serializers.Serializer):
    document_type = serializers.ChoiceField(choices=FiscalDocumentType.choices)
    service_order_id = serializers.UUIDField(required=False, allow_null=True)
    sale_id = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, attrs):
        has_os = bool(attrs.get("service_order_id"))
        has_sale = bool(attrs.get("sale_id"))
        if has_os == has_sale:
            raise serializers.ValidationError(
                "Informe exatamente um dos campos: service_order_id ou sale_id."
            )
        return attrs


class FiscalCancelSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=15, max_length=255)
