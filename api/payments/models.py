from decimal import Decimal, ROUND_HALF_UP
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models, transaction
from django.db.models import F, Q

from core.models import BaseModel, Workshop


class PaymentMethod(models.TextChoices):
    CASH = "CASH", "Dinheiro"
    PIX = "PIX", "PIX"
    CREDIT = "CREDIT", "Cartão de crédito"
    DEBIT = "DEBIT", "Cartão de débito"
    TRANSFER = "TRANSFER", "Transferência"


class PixAccount(BaseModel):
    """Conta PIX configurada pela oficina para recebimentos."""

    class KeyType(models.TextChoices):
        CNPJ = "CNPJ", "CNPJ"
        CPF = "CPF", "CPF"
        EMAIL = "EMAIL", "E-mail"
        PHONE = "PHONE", "Telefone"
        RANDOM = "RANDOM", "Chave aleatória"

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="pix_accounts",
        verbose_name="Oficina",
    )
    name = models.CharField(
        max_length=100,
        verbose_name="Identificação da conta",
        help_text="Ex: Banco Inter PJ, Sicredi Principal",
    )
    bank_name = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        verbose_name="Banco / Instituição",
    )
    key_type = models.CharField(
        max_length=10,
        choices=KeyType.choices,
        verbose_name="Tipo de chave",
    )
    pix_key = models.CharField(
        max_length=150,
        verbose_name="Chave PIX",
    )
    holder_name = models.CharField(
        max_length=150,
        blank=True,
        null=True,
        verbose_name="Nome do titular",
    )
    is_default = models.BooleanField(
        default=False,
        verbose_name="Conta padrão",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Conta PIX"
        verbose_name_plural = "Contas PIX"
        ordering = ["-is_default", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["workshop", "name"],
                condition=Q(is_active=True),
                name="uniq_pix_account_name_per_workshop",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.is_default and self.is_active:
            with transaction.atomic():
                PixAccount.objects.filter(
                    workshop_id=self.workshop_id,
                    is_active=True,
                    is_default=True,
                ).exclude(pk=self.pk).update(is_default=False)
                return super().save(*args, **kwargs)
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.pix_key})"


class PaymentMachine(BaseModel):
    """Maquininha de cartão configurada pela oficina."""

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="payment_machines",
        verbose_name="Oficina",
    )
    name = models.CharField(
        max_length=100,
        verbose_name="Nome da maquininha",
        help_text="Ex: Stone Balcão, PagBank Oficina, Mercado Pago",
    )
    acquirer = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        verbose_name="Operadora / Adquirente",
        help_text="Ex: Stone, Rede, Cielo, PagSeguro",
    )
    is_default = models.BooleanField(
        default=False,
        verbose_name="Maquininha padrão",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Maquininha"
        verbose_name_plural = "Maquininhas"
        ordering = ["-is_default", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["workshop", "name"],
                condition=Q(is_active=True),
                name="uniq_payment_machine_name_per_workshop",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.is_default and self.is_active:
            with transaction.atomic():
                PaymentMachine.objects.filter(
                    workshop_id=self.workshop_id,
                    is_active=True,
                    is_default=True,
                ).exclude(pk=self.pk).update(is_default=False)
                return super().save(*args, **kwargs)
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class PaymentMachineFee(BaseModel):
    """Regra de parcelamento e taxa por modalidade de uma maquininha."""

    class FeeMethod(models.TextChoices):
        DEBIT = PaymentMethod.DEBIT.value, PaymentMethod.DEBIT.label
        CREDIT = PaymentMethod.CREDIT.value, PaymentMethod.CREDIT.label
        PIX = PaymentMethod.PIX.value, "PIX na maquininha (QR Code)"

    machine = models.ForeignKey(
        PaymentMachine,
        on_delete=models.CASCADE,
        related_name="fees",
        verbose_name="Maquininha",
    )
    method = models.CharField(
        max_length=10,
        choices=FeeMethod.choices,
        verbose_name="Modalidade",
    )
    installments = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(24)],
        verbose_name="Parcelas",
        help_text="1 para à vista (débito, PIX ou crédito 1x), 2 a 24 para crédito parcelado",
    )
    fee_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
        verbose_name="Taxa (%)",
        help_text="Percentual descontado pela maquininha (ex: 2.49 para 2,49%)",
    )
    fee_fixed = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Taxa fixa (R$)",
        help_text="Tarifa fixa por transação em R$, caso exista",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Taxa da Maquininha"
        verbose_name_plural = "Taxas da Maquininha"
        ordering = ["method", "installments"]
        constraints = [
            models.UniqueConstraint(
                fields=["machine", "method", "installments"],
                condition=Q(is_active=True),
                name="uniq_fee_per_machine_method_installment",
            ),
            models.CheckConstraint(
                condition=Q(installments__gte=1) & Q(installments__lte=24),
                name="payment_machine_fee_installments_range",
            ),
            models.CheckConstraint(
                condition=Q(method="CREDIT") | Q(installments=1),
                name="payment_machine_fee_only_credit_allows_installments",
            ),
            models.CheckConstraint(
                condition=Q(fee_percentage__gte=0) & Q(fee_percentage__lte=100) & Q(fee_fixed__gte=0),
                name="payment_machine_fee_values_valid",
            ),
        ]

    def __str__(self):
        return f"{self.machine.name} — {self.get_method_display()} {self.installments}x ({self.fee_percentage}%)"


class Payment(BaseModel):
    """Pagamento (total ou parcial) registrado para uma Ordem de Serviço.

    Uma OS pode ter múltiplos registros de Payment (ex: PIX + Cartão de Crédito 3x).
    """

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="payments",
        verbose_name="Oficina",
    )
    service_order = models.ForeignKey(
        "service_order.ServiceOrder",
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="payments",
        verbose_name="Ordem de Serviço",
    )
    sale = models.ForeignKey(
        "sales.Sale",
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="payments",
        verbose_name="Venda",
    )
    method = models.CharField(
        max_length=10,
        choices=PaymentMethod.choices,
        verbose_name="Forma de pagamento",
    )
    machine = models.ForeignKey(
        PaymentMachine,
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="payments",
        verbose_name="Maquininha utilizada",
        help_text="Preenchido quando o pagamento passa por uma maquininha (Crédito, Débito ou PIX QR Code)",
    )
    pix_account = models.ForeignKey(
        PixAccount,
        on_delete=models.PROTECT,
        blank=True,
        null=True,
        related_name="payments",
        verbose_name="Conta PIX de destino",
        help_text="Preenchido quando o pagamento é PIX direto na conta da oficina",
    )
    installments = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(24)],
        verbose_name="Número de parcelas",
    )
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Valor pago (bruto)",
        help_text="Valor abatido do saldo da OS",
    )
    fee_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
        verbose_name="Taxa aplicada (%)",
    )
    fee_fixed = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Taxa fixa aplicada (R$)",
    )
    fee_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Valor total da taxa (R$)",
    )
    net_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Valor líquido recebido (R$)",
        help_text="Valor que efetivamente entra no caixa após desconto da maquininha",
    )
    notes = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        verbose_name="Observações / NSU / Comprovante",
    )
    paid_at = models.DateTimeField(auto_now_add=True, verbose_name="Pago em")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name="registered_payments",
        verbose_name="Registrado por",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Pagamento"
        verbose_name_plural = "Pagamentos"
        ordering = ["-paid_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="payment_amount_positive",
            ),
            models.CheckConstraint(
                condition=Q(installments__gte=1) & Q(installments__lte=24),
                name="payment_installments_range",
            ),
            models.CheckConstraint(
                condition=Q(method="CREDIT") | Q(installments=1),
                name="payment_only_credit_allows_installments",
            ),
            models.CheckConstraint(
                condition=Q(fee_amount__gte=0) & Q(net_amount__gte=0) & Q(fee_amount__lte=F("amount")),
                name="payment_fee_and_net_amount_valid",
            ),
            models.CheckConstraint(
                condition=(
                    (Q(service_order__isnull=False) & Q(sale__isnull=True))
                    | (Q(service_order__isnull=True) & Q(sale__isnull=False))
                ),
                name="payment_linked_to_service_order_or_sale",
            ),
        ]

    @property
    def installment_value(self) -> Decimal:
        """Valor de cada parcela para exibição."""
        return (self.amount / Decimal(self.installments)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

    def apply_machine_fee(self):
        """Busca a taxa configurada na maquininha e calcula fee_amount e net_amount."""
        self.fee_percentage = Decimal("0.00")
        self.fee_fixed = Decimal("0.00")

        if self.machine_id and self.method in (
            PaymentMethod.CREDIT,
            PaymentMethod.DEBIT,
            PaymentMethod.PIX,
        ):
            fee_rule = (
                PaymentMachineFee.objects.filter(
                    machine_id=self.machine_id,
                    method=self.method,
                    installments=self.installments,
                    is_active=True,
                ).first()
            )
            if fee_rule:
                self.fee_percentage = fee_rule.fee_percentage
                self.fee_fixed = fee_rule.fee_fixed

        percentage_cost = (self.amount * self.fee_percentage / Decimal("100.00")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        total_fee = min(self.amount, percentage_cost + self.fee_fixed)
        self.fee_amount = total_fee
        self.net_amount = self.amount - total_fee

    def save(self, *args, **kwargs):
        # Tira snapshot da taxa apenas na criação, preservando histórico se taxas mudarem depois.
        if self._state.adding:
            self.apply_machine_fee()
        super().save(*args, **kwargs)

    def __str__(self):
        if self.sale_id:
            return f"Pagamento R$ {self.amount} ({self.get_method_display()}) — Venda #{self.sale.number}"
        return f"Pagamento R$ {self.amount} ({self.get_method_display()}) — OS #{self.service_order.number}"
