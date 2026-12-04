from decimal import Decimal
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.models import BaseModel, Workshop
from payments.models import PaymentMethod, PixAccount


class FinancialEntry(BaseModel):
    """Lançamento de Contas a Pagar e Contas a Receber."""

    class EntryType(models.TextChoices):
        PAYABLE = "PAYABLE", "A pagar"
        RECEIVABLE = "RECEIVABLE", "A receber"

    class Category(models.TextChoices):
        PARTS = "PARTS", "Peças / Fornecedores"
        COMMISSION = "COMMISSION", "Comissões"
        PAYROLL = "PAYROLL", "Folha de pagamento"
        OUTSOURCED_SERVICE = "OUTSOURCED_SERVICE", "Serviço terceirizado"
        FIXED_EXPENSE = "FIXED_EXPENSE", "Despesa fixa"
        TAXES = "TAXES", "Impostos / Taxas"
        SALES_RECEIVABLE = "SALES_RECEIVABLE", "Recebimento"
        OTHER = "OTHER", "Outros"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pendente"
        PAID = "PAID", "Pago / Recebido"
        CANCELLED = "CANCELLED", "Cancelado"

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="financial_entries",
        verbose_name="Oficina",
    )
    entry_type = models.CharField(
        max_length=12,
        choices=EntryType.choices,
        verbose_name="Tipo",
    )
    category = models.CharField(
        max_length=24,
        choices=Category.choices,
        default=Category.OTHER,
        verbose_name="Categoria",
    )
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.PENDING,
        verbose_name="Status",
    )
    description = models.CharField(max_length=255, verbose_name="Descrição")
    counterparty = models.CharField(
        max_length=155,
        blank=True,
        null=True,
        verbose_name="Fornecedor / Pessoa",
    )
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Valor",
    )
    is_recurring = models.BooleanField(
        default=False,
        verbose_name="Fixa mensal (sem vencimento único)",
    )
    due_date = models.DateField(blank=True, null=True, verbose_name="Vencimento")
    paid_at = models.DateTimeField(blank=True, null=True, verbose_name="Pago / Recebido em")
    payment_method = models.CharField(
        max_length=10,
        choices=PaymentMethod.choices,
        blank=True,
        null=True,
        verbose_name="Forma de pagamento",
    )
    pix_account = models.ForeignKey(
        PixAccount,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="financial_entries",
        verbose_name="Conta PIX",
    )
    notes = models.TextField(blank=True, null=True, verbose_name="Observações")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="financial_entries",
        verbose_name="Registrado por",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Lançamento Financeiro"
        verbose_name_plural = "Lançamentos Financeiros"
        ordering = ["-is_recurring", "due_date", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="financial_entry_amount_positive",
            ),
        ]

    def __str__(self):
        return f"{self.get_entry_type_display()} — {self.description} (R$ {self.amount})"


class FinancialEntryPayment(BaseModel):
    """Registro de pagamento/recebimento mensal para lançamentos fixos recorrentes."""

    entry = models.ForeignKey(
        FinancialEntry,
        on_delete=models.CASCADE,
        related_name="monthly_payments",
        verbose_name="Lançamento",
    )
    reference_month = models.DateField(
        verbose_name="Mês de referência",
        help_text="Sempre normalizado para o 1º dia do mês (ex.: 2026-12-01).",
    )
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Valor pago",
    )
    paid_at = models.DateTimeField(
        default=timezone.now,
        verbose_name="Pago / Recebido em",
    )
    payment_method = models.CharField(
        max_length=10,
        choices=PaymentMethod.choices,
        blank=True,
        null=True,
        verbose_name="Forma de pagamento",
    )
    pix_account = models.ForeignKey(
        PixAccount,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="financial_entry_payments",
        verbose_name="Conta PIX",
    )
    paid_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="financial_entry_payments",
        verbose_name="Registrado por",
    )
    notes = models.TextField(blank=True, null=True, verbose_name="Observações")

    class Meta(BaseModel.Meta):
        verbose_name = "Pagamento Mensal"
        verbose_name_plural = "Pagamentos Mensais"
        ordering = ["-reference_month", "-paid_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["entry", "reference_month"],
                name="unique_financial_entry_reference_month",
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="financial_entry_payment_amount_positive",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.reference_month is not None:
            self.reference_month = self.reference_month.replace(day=1)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.entry.description} — {self.reference_month.strftime('%m/%Y')} (R$ {self.amount})"
