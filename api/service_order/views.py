import os
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from django.db import transaction
from django.http import FileResponse
from django.utils import timezone
from rest_framework import viewsets, filters, serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from .models import (
    ServiceOrder, ServiceOrderEvent,
    ServiceOrderAttachment,
)
from .serializers import (
    ServiceOrderSerializer,
    ServiceOrderAttachmentSerializer,
)
from payments.models import Payment, PaymentMethod
from payments.serializers import PaymentSerializer
from users.models import Role
from users.permissions import CanManageServiceOrders
from core.tenancy import TenantViewSetMixin
from products.services.stock import StockService


class ServiceOrderViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = ServiceOrder.objects.select_related(
        "workshop", "client", "client__address",
        "vehicle", "vehicle__owner", "vehicle__owner__address",
        "created_by",
    ).prefetch_related(
        "services__service__employee__address", "products__product",
        "payments__machine", "payments__pix_account", "payments__created_by",
        "events__created_by", "services__mechanic__address", "products__seller",
    ).all()
    serializer_class = ServiceOrderSerializer

    permission_classes = [CanManageServiceOrders]

    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["status", "client",]
    search_fields = ["number", "client__name", "vehicle__license_plate", "description"]
    ordering_fields = ["created_at", "number", "total_price", "status"]
    ordering = ["-created_at"]

    MECHANIC_EDITABLE_FIELDS = {"observations"}
    
    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        
        vehicle_brand = (params.get("vehicle_brand") or "").strip()
        if vehicle_brand:
            queryset = queryset.filter(vehicle__brand__icontains=vehicle_brand)
            
        vehicle_model = (params.get("vehicle_model") or "").strip()
        if vehicle_model:
            queryset = queryset.filter(vehicle__model__icontains=vehicle_model)
            
        mechanic = (params.get("mechanic") or "").strip()
        if mechanic:
            from django.core.exceptions import ValidationError as DjangoValidationError
            
            try:
                queryset = queryset.filter(services__mechanic_id=mechanic).distinct()
            except (DjangoValidationError, ValueError):
                return queryset.none()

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
            
    

    def update(self, request, *args, **kwargs):
        if request.user.role == Role.MECHANIC:
            extra = set(request.data.keys()) - self.MECHANIC_EDITABLE_FIELDS
            if extra:
                raise PermissionDenied(
                    "Mecânicos só podem atualizar observações e o mecânico responsável."
                )
        return super().update(request, *args, **kwargs)

    def perform_destroy(self, instance):
        if self.request.user.role not in (Role.ADMIN, Role.MANAGER):
            raise PermissionDenied("Apenas administradores e gerentes podem excluir ordens de serviço.")
        if instance.payments.exists():
            raise ValidationError(
                "Estorne os pagamentos antes de excluir a ordem de serviço."
            )
        with transaction.atomic():
            StockService.release_service_order_stock(
                instance,
                user=self.request.user,
                reason=f"OS #{instance.number} — exclusão",
            )
            instance.delete()

    @action(detail=True, methods=["post"], url_path="change-status")
    def change_status(self, request, pk=None):
        with transaction.atomic():
            service_order = ServiceOrder.objects.select_for_update().get(
                pk=self.get_object().pk
            )

            previous_status = service_order.status
            new_status = request.data.get("status")

            if new_status not in ServiceOrder.Status.values:
                return Response(
                    {"detail": "Status inválido."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not service_order.can_transition_to(new_status):
                return Response(
                    {"detail": f"Transição de status inválida: {service_order.status} → {new_status}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            service_order.status = new_status

            if new_status in ServiceOrder.CLOSED_STATUSES:
                service_order.closed_at = timezone.now()

            service_order.save(update_fields=["status", "closed_at", "updated_at"])

            ServiceOrderEvent.objects.create(
                service_order=service_order,
                from_status=previous_status,
                to_status=new_status,
                description=f"Status alterado de {previous_status} para {new_status}",
                created_by=request.user,
            )

            if new_status == ServiceOrder.Status.CANCELLED:
                StockService.release_service_order_stock(
                    service_order,
                    user=request.user,
                    reason=f"OS #{service_order.number} — cancelamento",
                )

        return Response(self.get_serializer(service_order).data)


    @staticmethod
    def _apply_order_discount(locked_order, raw_discount, user):
        field = serializers.DecimalField(
            max_digits=10,
            decimal_places=2,
            min_value=Decimal("0.00"),
        )
        new_discount = field.run_validation(raw_discount)
        subtotal = locked_order.subtotal_price
        if new_discount > subtotal:
            raise ValidationError(
                {"discount": f"O desconto ({new_discount}) não pode exceder o subtotal da OS ({subtotal})."}
            )
        new_total = subtotal - new_discount
        paid_total = locked_order.paid_total
        if new_total < paid_total:
            raise ValidationError(
                {
                    "discount": (
                        f"O valor final da OS ({new_total}) não pode ser menor que o valor já pago ({paid_total})."
                    )
                }
            )
        if new_discount != locked_order.discount or new_total != locked_order.total_price:
            locked_order.discount = new_discount
            locked_order.total_price = new_total
            locked_order.save(update_fields=["discount", "total_price", "updated_at"])
            ServiceOrderEvent.objects.create(
                service_order=locked_order,
                description=f"Desconto da OS ajustado para R$ {new_discount:.2f}",
                created_by=user,
            )

    @staticmethod
    def _format_payment_event(payment):
        method_label = payment.get_method_display()
        if payment.method == PaymentMethod.CREDIT and payment.installments > 1:
            method_label = f"{method_label} {payment.installments}x"

        details = [method_label]
        if payment.machine_id:
            details.append(payment.machine.name)
        elif payment.pix_account_id:
            details.append(f"Conta PIX: {payment.pix_account.name}")

        return f"Pagamento de R$ {payment.amount:.2f} registrado ({' — '.join(details)})"

    @action(detail=True, methods=["post"], url_path="discount")
    def discount(self, request, pk=None):
        """Aplica ou ajusta o desconto geral no fechamento da OS."""
        service_order = self.get_object()
        if "discount" not in request.data:
            raise ValidationError({"discount": "Informe o valor do desconto."})

        with transaction.atomic():
            locked_order = ServiceOrder.objects.select_for_update().get(pk=service_order.pk)
            if locked_order.status == ServiceOrder.Status.CANCELLED:
                return Response(
                    {"detail": "Não é possível aplicar desconto em uma OS cancelada."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            self._apply_order_discount(locked_order, request.data.get("discount"), request.user)

        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["get", "post"], url_path="payments")
    def payments(self, request, pk=None):
        service_order = self.get_object()

        if request.method == "GET":
            queryset = service_order.payments.select_related(
                "created_by", "machine", "pix_account"
            )
            serializer = PaymentSerializer(queryset, many=True)
            return Response(serializer.data)

        has_batch = isinstance(request.data, dict) and "payments" in request.data

        with transaction.atomic():
            locked_order = ServiceOrder.objects.select_for_update().get(pk=service_order.pk)
            if locked_order.status == ServiceOrder.Status.CANCELLED:
                return Response(
                    {"detail": "Não é possível registrar pagamentos em uma OS cancelada."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if isinstance(request.data, dict) and "discount" in request.data and request.data["discount"] is not None:
                self._apply_order_discount(locked_order, request.data["discount"], request.user)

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

                if batch_total > locked_order.balance:
                    raise ValidationError(
                        {
                            "detail": (
                                f"O valor total dos pagamentos ({batch_total:.2f}) não pode exceder "
                                f"o saldo da OS ({locked_order.balance:.2f})."
                            )
                        }
                    )

                created = []
                for item_serializer in serializers_list:
                    payment = item_serializer.save(
                        service_order=locked_order,
                        workshop=locked_order.workshop,
                        created_by=request.user,
                    )
                    ServiceOrderEvent.objects.create(
                        service_order=locked_order,
                        description=self._format_payment_event(payment),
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
            if amount > locked_order.balance:
                raise ValidationError(
                    {
                        "detail": (
                            f"O valor do pagamento não pode exceder o saldo da OS ({locked_order.balance})."
                        )
                    }
                )

            payment = serializer.save(
                service_order=locked_order,
                workshop=locked_order.workshop,
                created_by=request.user,
            )
            ServiceOrderEvent.objects.create(
                service_order=locked_order,
                description=self._format_payment_event(payment),
                created_by=request.user,
            )

        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["delete"], url_path="payments/(?P<payment_id>[^/.]+)")
    def delete_payment(self, request, pk=None, payment_id=None):
        if request.user.role not in (Role.ADMIN, Role.MANAGER):
            raise PermissionDenied(
                "Apenas administradores e gerentes podem estornar pagamentos."
            )

        service_order = self.get_object()
        try:
            payment = service_order.payments.get(pk=payment_id)
        except Payment.DoesNotExist:
            return Response(
                {"detail": "Pagamento não encontrado."},
                status=status.HTTP_404_NOT_FOUND,
            )

        ServiceOrderEvent.objects.create(
            service_order=service_order,
            description=f"Pagamento de R$ {payment.amount:.2f} estornado",
            created_by=request.user,
        )
        payment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


    @action(detail=True, methods=["get", "post"], url_path="attachments")
    def attachments(self, request, pk=None):
        service_order = self.get_object()

        if request.method == "GET":
            serializer = ServiceOrderAttachmentSerializer(
                service_order.attachments.select_related("uploaded_by"),
                many=True,
                context=self.get_serializer_context(),
            )
            return Response(serializer.data)

        serializer = ServiceOrderAttachmentSerializer(
            data=request.data,
            context=self.get_serializer_context(),
        )
        serializer.is_valid(raise_exception=True)
        serializer.save(
            service_order=service_order,
            uploaded_by=request.user,
        )
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["delete"], url_path="attachments/(?P<attachment_id>[^/.]+)")
    def delete_attachment(self, request, pk=None, attachment_id=None):
        if request.user.role not in (Role.ADMIN, Role.MANAGER):
            raise PermissionDenied(
                "Apenas administradores e gerentes podem remover anexos."
            )

        service_order = self.get_object()
        try:
            attachment = service_order.attachments.get(pk=attachment_id)
        except ServiceOrderAttachment.DoesNotExist:
            return Response(
                {"detail": "Anexo não encontrado."},
                status=status.HTTP_404_NOT_FOUND,
            )

        attachment.file.delete(save=False)
        attachment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["get"],
        url_path=r"attachments/(?P<attachment_id>[^/.]+)/download",
        url_name="download-attachment",
    )
    def download_attachment(self, request, pk=None, attachment_id=None):
        service_order = self.get_object()
        try:
            attachment = service_order.attachments.get(pk=attachment_id)
        except ServiceOrderAttachment.DoesNotExist:
            return Response(
                {"detail": "Anexo não encontrado."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not attachment.file or not attachment.file.storage.exists(attachment.file.name):
            return Response(
                {"detail": "Arquivo do anexo não encontrado."},
                status=status.HTTP_404_NOT_FOUND,
            )

        ext = os.path.splitext(attachment.file.name)[1].lower()
        content_type = ServiceOrderAttachmentSerializer.EXTENSION_CONTENT_TYPES.get(
            ext, "application/octet-stream"
        )
        filename = os.path.basename(attachment.file.name)

        response = FileResponse(
            attachment.file.open("rb"),
            content_type=content_type,
            as_attachment=False,
            filename=filename,
        )
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        response["Cache-Control"] = "private, no-store"
        return response
