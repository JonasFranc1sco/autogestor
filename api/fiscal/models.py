from decimal import Decimal
from django.core.validators import MinValueValidator
from django.db import models
from core.models import BaseModel, Workshop


class FiscalProviderType(models.TextChoices):
    MOCK = "MOCK", "Simulador local (Mock)"
    NUVEM_FISCAL = "NUVEM_FISCAL", "Nuvem Fiscal"
    FOCUS_NFE = "FOCUS_NFE", "Focus NFe"


class FiscalEnvironment(models.TextChoices):
    HOMOLOGATION = "HOMOLOGATION", "Homologação (Testes)"
    PRODUCTION = "PRODUCTION", "Produção"


class TaxRegime(models.TextChoices):
    SIMPLES_NACIONAL = "SIMPLES_NACIONAL", "Simples Nacional"
    SIMPLES_EXCESSO = "SIMPLES_EXCESSO", "Simples Nacional — Excesso de Sublimite"
    REGIME_NORMAL = "REGIME_NORMAL", "Regime Normal (Lucro Presumido / Real)"


class FiscalDocumentType(models.TextChoices):
    NFE = "NFE", "NF-e (Modelo 55 — Produtos)"
    NFCE = "NFCE", "NFC-e (Modelo 65 — Consumidor)"
    NFSE = "NFSE", "NFS-e (Serviços)"


class FiscalDocumentStatus(models.TextChoices):
    DRAFT = "DRAFT", "Rascunho"
    PROCESSING = "PROCESSING", "Processando"
    AUTHORIZED = "AUTHORIZED", "Autorizada"
    REJECTED = "REJECTED", "Rejeitada"
    CANCELLED = "CANCELLED", "Cancelada"


class WorkshopFiscalConfig(BaseModel):
    """Configuração fiscal por oficina (emitente) — agnóstica de provedor."""

    workshop = models.OneToOneField(
        Workshop,
        on_delete=models.PROTECT,
        related_name="fiscal_config",
        verbose_name="Oficina",
    )

    is_enabled = models.BooleanField(default=False, verbose_name="Emissão fiscal ativa")
    environment = models.CharField(
        max_length=16,
        choices=FiscalEnvironment.choices,
        default=FiscalEnvironment.HOMOLOGATION,
        verbose_name="Ambiente",
    )

    # Provedor padrão e overrides opcionais por tipo de nota (zero lock-in)
    provider = models.CharField(
        max_length=24,
        choices=FiscalProviderType.choices,
        default=FiscalProviderType.MOCK,
        verbose_name="Provedor padrão",
    )
    nfe_provider = models.CharField(
        max_length=24,
        choices=FiscalProviderType.choices,
        blank=True,
        null=True,
        verbose_name="Provedor NF-e (opcional)",
    )
    nfce_provider = models.CharField(
        max_length=24,
        choices=FiscalProviderType.choices,
        blank=True,
        null=True,
        verbose_name="Provedor NFC-e (opcional)",
    )
    nfse_provider = models.CharField(
        max_length=24,
        choices=FiscalProviderType.choices,
        blank=True,
        null=True,
        verbose_name="Provedor NFS-e (opcional)",
    )

    # Identificação do emitente
    legal_name = models.CharField(
        max_length=200,
        blank=True,
        default="",
        verbose_name="Razão Social",
    )
    trade_name = models.CharField(
        max_length=200,
        blank=True,
        default="",
        verbose_name="Nome Fantasia",
    )
    state_registration = models.CharField(
        max_length=30,
        blank=True,
        null=True,
        verbose_name="Inscrição Estadual (IE)",
    )
    municipal_registration = models.CharField(
        max_length=30,
        blank=True,
        null=True,
        verbose_name="Inscrição Municipal (IM)",
    )
    cnae = models.CharField(
        max_length=15,
        blank=True,
        null=True,
        verbose_name="CNAE principal",
    )
    tax_regime = models.CharField(
        max_length=24,
        choices=TaxRegime.choices,
        default=TaxRegime.SIMPLES_NACIONAL,
        verbose_name="Regime tributário",
    )

    # Numeração e séries
    nfe_series = models.PositiveIntegerField(default=1, verbose_name="Série NF-e")
    nfe_next_number = models.PositiveIntegerField(default=1, verbose_name="Próximo número NF-e")
    nfce_series = models.PositiveIntegerField(default=1, verbose_name="Série NFC-e")
    nfce_next_number = models.PositiveIntegerField(default=1, verbose_name="Próximo número NFC-e")
    nfse_rps_series = models.CharField(max_length=10, default="RPS", verbose_name="Série RPS NFS-e")
    nfse_next_rps_number = models.PositiveIntegerField(default=1, verbose_name="Próximo número RPS")

    # Credenciais NFC-e (CSC)
    csc_id = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        verbose_name="ID do CSC (NFC-e)",
    )
    csc_token = models.CharField(
        max_length=128,
        blank=True,
        null=True,
        verbose_name="Código CSC (NFC-e)",
    )

    # Metadados do Certificado Digital A1 (nunca expor arquivo/senha na API)
    certificate_filename = models.CharField(max_length=255, blank=True, null=True)
    certificate_subject = models.CharField(max_length=255, blank=True, null=True)
    certificate_expires_at = models.DateTimeField(blank=True, null=True)
    certificate_uploaded_at = models.DateTimeField(blank=True, null=True)
    provider_company_synced = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        verbose_name = "Configuração Fiscal"
        verbose_name_plural = "Configurações Fiscais"

    def resolve_provider(self, document_type: str) -> str:
        mapping = {
            FiscalDocumentType.NFE: self.nfe_provider,
            FiscalDocumentType.NFCE: self.nfce_provider,
            FiscalDocumentType.NFSE: self.nfse_provider,
        }
        return mapping.get(document_type) or self.provider

    def __str__(self):
        return f"Fiscal — {self.workshop.name} ({self.provider})"


class FiscalDocument(BaseModel):
    """Documento fiscal emitido pela oficina (NF-e, NFC-e ou NFS-e)."""

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="fiscal_documents",
        verbose_name="Oficina",
    )
    document_type = models.CharField(
        max_length=8,
        choices=FiscalDocumentType.choices,
        verbose_name="Tipo",
    )
    status = models.CharField(
        max_length=16,
        choices=FiscalDocumentStatus.choices,
        default=FiscalDocumentStatus.PROCESSING,
        verbose_name="Status",
    )
    environment = models.CharField(
        max_length=16,
        choices=FiscalEnvironment.choices,
        default=FiscalEnvironment.HOMOLOGATION,
        verbose_name="Ambiente",
    )
    provider = models.CharField(
        max_length=24,
        choices=FiscalProviderType.choices,
        default=FiscalProviderType.MOCK,
        verbose_name="Provedor",
    )
    provider_reference = models.CharField(
        max_length=120,
        blank=True,
        null=True,
        db_index=True,
        verbose_name="Referência no provedor",
    )

    service_order = models.ForeignKey(
        "service_order.ServiceOrder",
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="fiscal_documents",
        verbose_name="Ordem de Serviço",
    )
    sale = models.ForeignKey(
        "sales.Sale",
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="fiscal_documents",
        verbose_name="Venda",
    )
    client = models.ForeignKey(
        "clients.Client",
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="fiscal_documents",
        verbose_name="Cliente",
    )

    number = models.PositiveIntegerField(blank=True, null=True, verbose_name="Número")
    series = models.CharField(max_length=10, blank=True, null=True, verbose_name="Série")
    access_key = models.CharField(
        max_length=44,
        blank=True,
        null=True,
        db_index=True,
        verbose_name="Chave de acesso",
    )
    protocol = models.CharField(max_length=64, blank=True, null=True, verbose_name="Protocolo")
    verification_code = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        verbose_name="Código de verificação (NFS-e)",
    )
    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Valor total",
    )

    issued_at = models.DateTimeField(blank=True, null=True, verbose_name="Emitida em")
    cancelled_at = models.DateTimeField(blank=True, null=True, verbose_name="Cancelada em")
    cancellation_reason = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        verbose_name="Justificativa do cancelamento",
    )
    error_message = models.TextField(blank=True, null=True, verbose_name="Mensagem de erro/rejeição")

    xml_content = models.TextField(blank=True, null=True, verbose_name="XML autorizado")
    xml_url = models.URLField(max_length=500, blank=True, null=True, verbose_name="URL do XML")
    pdf_url = models.URLField(max_length=500, blank=True, null=True, verbose_name="URL do PDF")

    payload_snapshot = models.JSONField(default=dict, blank=True)
    response_snapshot = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(
        "users.User",
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="fiscal_documents_created",
        verbose_name="Emitido por",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Documento Fiscal"
        verbose_name_plural = "Documentos Fiscais"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["workshop", "document_type", "status"]),
            models.Index(fields=["workshop", "created_at"]),
        ]

    def __str__(self):
        return f"{self.document_type} #{self.number or '—'} ({self.status})"


class FiscalWebhookEvent(BaseModel):
    """Registro idempotente de eventos recebidos via webhook de provedores fiscais."""

    event_id = models.CharField(max_length=120, unique=True)
    provider = models.CharField(max_length=24, choices=FiscalProviderType.choices)
    event_type = models.CharField(max_length=64)
    payload = models.JSONField(default=dict)
    processed_at = models.DateTimeField(auto_now_add=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Evento Webhook Fiscal"
        verbose_name_plural = "Eventos Webhook Fiscal"
        ordering = ["-processed_at"]

    def __str__(self):
        return f"{self.provider}:{self.event_type} ({self.event_id})"
