from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from django.db import transaction
from django.utils import timezone
from rest_framework import filters, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from core.tenancy import TenantViewSetMixin
from payments.models import Payment
from payments.serializers import PaymentSerializer
from products.services.stock import StockService
from users.models import Role
from users.permissions import CanManageSales

from .models import Sale
from .serializers import SaleSerializer


class SaleViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = Sale.objects.select_related(
        "workshop", "client", "client__address", "seller", "created_by",
    ).prefetch_related(
        "products__product",
        "payments__machine",
        "payments__pix_account",
        "payments__created_by",
    ).all()
    serializer_class = SaleSerializer
    permission_classes = [CanManageSales]

    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["status", "client", "seller"]
    search_fields = ["number", "client__name", "seller__full_name"]
    ordering_fields = ["created_at", "number", "total_price", "status"]
    ordering = ["-created_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params

        raw_tz = (params.get("tz") or "").strip()
        user_tz = timezone.get_current_timezone()
        if raw_tz:
            try:
                user_tz = ZoneInfo(raw_tz)
            except (ZoneInfoNotFoundError, KeyError, ValueError):
                pass

        date_from = (params.get("date_from") or "").strip()
        if date_from:
            try:
                d_from = datetime.strptime(date_from, "%Y-%m-%d").date()
            except ValueError:
                raise ValidationError({"date_from": "Data inválida. Use YYYY-MM-DD."})
            queryset = queryset.filter(
                created_at__gte=datetime.combine(d_from, datetime.min.time(), tzinfo=user_tz)
            )

        date_to = (params.get("date_to") or "").strip()
        if date_to:
            try:
                d_to = datetime.strptime(date_to, "%Y-%m-%d").date()
            except ValueError:
                raise ValidationError({"date_to": "Data inválida. Use YYYY-MM-DD."})
            queryset = queryset.filter(
                created_at__lte=datetime.combine(d_to, datetime.max.time(), tzinfo=user_tz)
            )

        return queryset

    def perform_destroy(self, instance):
        if self.request.user.role not in (Role.ADMIN, Role.MANAGER):
            raise PermissionDenied(
                "Apenas administradores e gerentes podem excluir vendas."
            )
        if instance.payments.exists():
            raise ValidationError(
                "Estorne os pagamentos antes de excluir a venda."
            )
        with transaction.atomic():
            StockService.release_sale_stock(
                instance,
                user=self.request.user,
                reason=f"Venda #{instance.number} — exclusão",
            )
            instance.delete()

    @action(detail=True, methods=["post"], url_path="change-status")
    def change_status(self, request, pk=None):
        with transaction.atomic():
            sale = Sale.objects.select_for_update().get(pk=self.get_object().pk)
            new_status = request.data.get("status")

            if new_status not in Sale.Status.values:
                return Response(
                    {"detail": "Status inválido."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not sale.can_transition_to(new_status):
                return Response(
                    {"detail": f"Transição de status inválida: {sale.status} → {new_status}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            sale.status = new_status
            if new_status in Sale.CLOSED_STATUSES:
                sale.closed_at = timezone.now()

            sale.save(update_fields=["status", "closed_at", "updated_at"])

            if new_status == Sale.Status.CANCELLED:
                StockService.release_sale_stock(
                    sale,
                    user=request.user,
                    reason=f"Venda #{sale.number} — cancelamento",
                )

        return Response(self.get_serializer(sale).data)

    @staticmethod
    def _apply_sale_discount(locked_sale, raw_discount):
        field = serializers.DecimalField(
            max_digits=10,
            decimal_places=2,
            min_value=Decimal("0.00"),
        )
        new_discount = field.run_validation(raw_discount)
        subtotal = locked_sale.subtotal_price
        if new_discount > subtotal:
            raise ValidationError(
                {"discount": f"O desconto ({new_discount}) não pode exceder o subtotal da venda ({subtotal})."}
            )
        new_total = subtotal - new_discount
        paid_total = locked_sale.paid_total
        if new_total < paid_total:
            raise ValidationError(
                {
                    "discount": (
                        f"O valor final da venda ({new_total}) não pode ser menor que o valor já pago ({paid_total})."
                    )
                }
            )
        if new_discount != locked_sale.discount or new_total != locked_sale.total_price:
            locked_sale.discount = new_discount
            locked_sale.total_price = new_total
            locked_sale.save(update_fields=["discount", "total_price", "updated_at"])

    @action(detail=True, methods=["post"], url_path="discount")
    def discount(self, request, pk=None):
        """Aplica ou ajusta o desconto geral no fechamento da venda."""
        sale = self.get_object()
        if "discount" not in request.data:
            raise ValidationError({"discount": "Informe o valor do desconto."})

        with transaction.atomic():
            locked_sale = Sale.objects.select_for_update().get(pk=sale.pk)
            if locked_sale.status == Sale.Status.CANCELLED:
                return Response(
                    {"detail": "Não é possível aplicar desconto em uma venda cancelada."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            self._apply_sale_discount(locked_sale, request.data.get("discount"))

        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["get", "post"], url_path="payments")
    def payments(self, request, pk=None):
        sale = self.get_object()

        if request.method == "GET":
            queryset = sale.payments.select_related(
                "created_by", "machine", "pix_account"
            )
            serializer = PaymentSerializer(queryset, many=True)
            return Response(serializer.data)

        has_batch = isinstance(request.data, dict) and "payments" in request.data

        with transaction.atomic():
            locked_sale = Sale.objects.select_for_update().get(pk=sale.pk)
            if locked_sale.status == Sale.Status.CANCELLED:
                return Response(
                    {"detail": "Não é possível registrar pagamentos em uma venda cancelada."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if isinstance(request.data, dict) and "discount" in request.data and request.data["discount"] is not None:
                self._apply_sale_discount(locked_sale, request.data["discount"])

            if has_batch:
                raw_payments = request.data.get("payments")
                if not isinstance(raw_payments, list) or len(raw_payments) == 0:
                    raise ValidationError({"payments": "Informe ao menos uma forma de pagamento."})

                serializers_list = []
                batch_total = Decimal("0.00")
                for item in raw_payments:
                    item_serializer = PaymentSerializer(
                        data=item,
                        context=self.get_serializer_context(),
                    )
                    item_serializer.is_valid(raise_exception=True)
                    batch_total += item_serializer.validated_data["amount"]
                    serializers_list.append(item_serializer)

                if batch_total > locked_sale.balance:
                    raise ValidationError(
                        {
                            "detail": (
                                f"O valor total dos pagamentos ({batch_total:.2f}) não pode exceder "
                                f"o saldo da venda ({locked_sale.balance:.2f})."
                            )
                        }
                    )

                created = []
                for item_serializer in serializers_list:
                    payment = item_serializer.save(
                        sale=locked_sale,
                        workshop=locked_sale.workshop,
                        created_by=request.user,
                    )
                    created.append(payment)

                return Response(
                    PaymentSerializer(created, many=True).data,
                    status=status.HTTP_201_CREATED,
                )

            serializer = PaymentSerializer(
                data=request.data,
                context=self.get_serializer_context(),
            )
            serializer.is_valid(raise_exception=True)

            amount = serializer.validated_data["amount"]
            if amount > locked_sale.balance:
                raise ValidationError(
                    {
                        "detail": (
                            f"O valor do pagamento não pode exceder o saldo da venda ({locked_sale.balance})."
                        )
                    }
                )

            payment = serializer.save(
                sale=locked_sale,
                workshop=locked_sale.workshop,
                created_by=request.user,
            )

        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["delete"], url_path="payments/(?P<payment_id>[^/.]+)")
    def delete_payment(self, request, pk=None, payment_id=None):
        if request.user.role not in (Role.ADMIN, Role.MANAGER):
            raise PermissionDenied(
                "Apenas administradores e gerentes podem estornar pagamentos."
            )

        sale = self.get_object()
        try:
            payment = sale.payments.get(pk=payment_id)
        except Payment.DoesNotExist:
            return Response(
                {"detail": "Pagamento não encontrado."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
