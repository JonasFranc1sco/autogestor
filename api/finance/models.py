from decimal import Decimal
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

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
