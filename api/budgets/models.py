from decimal import Decimal
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models, transaction

from clients.models import Client
from core.models import BaseModel, Workshop
from vehicles.models import Vehicle


class Budget(BaseModel):
    """Orçamento persistido da oficina (pendente, aprovado ou recusado com motivo)."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pendente"
        APPROVED = "APPROVED", "Aprovado"
        REJECTED = "REJECTED", "Recusado"

    workshop = models.ForeignKey(
        Workshop,
        on_delete=models.PROTECT,
        related_name="budgets",
        verbose_name="Oficina",
    )
    number = models.PositiveIntegerField(
        editable=False,
        help_text="Número sequencial do orçamento na oficina",
    )
    client = models.ForeignKey(
        Client,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="budgets",
        verbose_name="Cliente",
    )
    client_name = models.CharField(
        max_length=155,
        blank=True,
        null=True,
        verbose_name="Nome do cliente (avulso)",
    )
    vehicle = models.ForeignKey(
        Vehicle,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="budgets",
        verbose_name="Veículo",
    )
    vehicle_label = models.CharField(
        max_length=155,
        blank=True,
        null=True,
        verbose_name="Veículo (texto livre)",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        verbose_name="Status",
    )
    rejection_reason = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        verbose_name="Motivo da recusa",
    )
    total_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        verbose_name="Valor total",
    )
    notes = models.TextField(blank=True, null=True, verbose_name="Observações")
    decided_at = models.DateTimeField(blank=True, null=True, verbose_name="Decidido em")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_budgets",
        verbose_name="Criado por",
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Orçamento"
        verbose_name_plural = "Orçamentos"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["workshop", "number"],
                name="uniq_budget_number_per_workshop",
            ),
        ]

    def save(self, *args, **kwargs):
        if self._state.adding and not self.number:
            with transaction.atomic():
                Workshop.objects.select_for_update().filter(pk=self.workshop_id).first()
                last_number = (
                    Budget.objects
                    .filter(workshop_id=self.workshop_id)
                    .order_by("-number")
                    .values_list("number", flat=True)
                    .first()
                )
                self.number = (last_number or 0) + 1
                return super().save(*args, **kwargs)
        super().save(*args, **kwargs)

    @property
    def display_client_name(self):
        if self.client_id and self.client:
            return self.client.name
        return self.client_name or "Cliente avulso"

    def __str__(self):
        return f"Orçamento #{self.number} — {self.display_client_name}"
