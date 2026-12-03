from decimal import Decimal
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F, Q

from core.models import BaseModel, Workshop
from clients.models import Client
from products.models import Product


class Sale(BaseModel):
    """Venda direta de produtos (balcão)."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "Aberta"
        DONE = "DONE", "Concluída"
        CANCELLED = "CANCELLED", "Cancelada"

    STATUS_TRANSITIONS = {
        Status.OPEN: {Status.DONE, Status.CANCELLED},
        Status.DONE: set(),
        Status.CANCELLED: set(),
    }

    CLOSED_STATUSES = {Status.DONE, Status.CANCELLED}

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="sales",
        verbose_name="Oficina",
    )
    number = models.PositiveIntegerField(
        editable=False,
        help_text="Número sequencial da venda na oficina",
    )
    client = models.ForeignKey(
        Client,
        on_delete=models.PROTECT,
        related_name="sales",
        verbose_name="Cliente",
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_as_seller",
        verbose_name="Vendedor",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_sales",
        verbose_name="Criada por",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
    )
    discount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Desconto no fechamento",
        help_text="Desconto geral aplicado no pagamento/fechamento da venda",
    )
    total_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        help_text="Valor total da venda",
    )
    stock_released = models.BooleanField(
        default=False,
        editable=False,
        verbose_name="Estoque devolvido",
        help_text="Marca que os produtos da venda já foram devolvidos ao estoque",
    )
    opened_at = models.DateTimeField(auto_now_add=True, verbose_name="Aberta em")
    closed_at = models.DateTimeField(blank=True, null=True, verbose_name="Encerrada em")

    class Meta(BaseModel.Meta):
        verbose_name = "Venda"
        verbose_name_plural = "Vendas"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["workshop", "number"],
                name="uniq_sale_number_per_workshop",
            ),
            models.CheckConstraint(
                condition=Q(discount__gte=0),
                name="sale_discount_non_negative",
            ),
        ]

    def __str__(self):
        return f"Venda #{self.number} — {self.client.name}"

    def save(self, *args, **kwargs):
        from django.utils import timezone

        if self.status in self.CLOSED_STATUSES and self.closed_at is None:
            self.closed_at = timezone.now()

        if self._state.adding and not self.number:
            from django.db import transaction

            with transaction.atomic():
                Workshop.objects.select_for_update().filter(pk=self.workshop_id).first()
                last_number = (
                    Sale.objects
                    .filter(workshop_id=self.workshop_id)
                    .order_by("-number")
                    .values_list("number", flat=True)
                    .first()
                )
                self.number = (last_number or 0) + 1
                return super().save(*args, **kwargs)
        super().save(*args, **kwargs)

    @property
    def subtotal_price(self):
        return sum((item.total_price for item in self.products.all()), Decimal("0.00"))

    @property
    def paid_total(self):
        return sum((payment.amount for payment in self.payments.all()), Decimal("0.00"))

    @property
    def total_fees(self):
        return sum((payment.fee_amount for payment in self.payments.all()), Decimal("0.00"))

    @property
    def net_paid_total(self):
        return sum((payment.net_amount for payment in self.payments.all()), Decimal("0.00"))

    @property
    def balance(self):
        return self.total_price - self.paid_total

    def calculate_total(self):
        return max(Decimal("0.00"), self.subtotal_price - (self.discount or Decimal("0.00")))

    def can_transition_to(self, new_status):
        return new_status in self.STATUS_TRANSITIONS.get(self.status, set())


class SaleProduct(BaseModel):
    """Produto incluído em uma venda."""

    sale = models.ForeignKey(
        Sale,
        on_delete=models.CASCADE,
        related_name="products",
        verbose_name="Venda",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="sale_items",
        verbose_name="Produto",
    )
    quantity = models.PositiveIntegerField(default=1, verbose_name="Quantidade")
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Preço unitário",
    )
    discount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Desconto",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Produto da Venda"
        verbose_name_plural = "Produtos da Venda"
        constraints = [
            models.UniqueConstraint(
                fields=["sale", "product"],
                name="uniq_product_per_sale",
            ),
            models.CheckConstraint(
                condition=Q(quantity__gte=1),
                name="sale_product_quantity_at_least_one",
            ),
            models.CheckConstraint(
                condition=Q(price__gte=0) & Q(discount__gte=0),
                name="sale_product_values_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(discount__lte=F("price") * F("quantity")),
                name="sale_product_discount_not_above_total",
            ),
        ]

    @property
    def total_price(self):
        return (self.price * self.quantity) - self.discount

    def __str__(self):
        return f"{self.product.name} x{self.quantity} — Venda #{self.sale.number}"
