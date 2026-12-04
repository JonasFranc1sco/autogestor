from datetime import datetime, time, timedelta
import hmac
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.db.models import Count, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.tenancy import TenantViewSetMixin, tenant_of
from fiscal.models import (
    FiscalDocument,
    FiscalDocumentStatus,
    FiscalDocumentType,
    FiscalProviderType,
    FiscalWebhookEvent,
)
from fiscal.permissions import CanManageFiscalConfig, CanManageFiscalDocuments
from fiscal.providers import get_fiscal_provider
from fiscal.serializers import (
    CertificateUploadSerializer,
    FiscalCancelSerializer,
    FiscalDocumentSerializer,
    FiscalEmitSerializer,
    WorkshopFiscalConfigSerializer,
)
from fiscal.services import (
    cancel_fiscal_document,
    emit_fiscal_document,
    get_or_create_fiscal_config,
    sync_fiscal_document,
    upload_workshop_certificate,
)
from sales.models import Sale
from service_order.models import ServiceOrder


def _resolve_tz(tz_name: str | None):
    if tz_name:
        try:
            return ZoneInfo(tz_name)
        except (ZoneInfoNotFoundError, ValueError):
            pass
    return timezone.get_current_timezone()


class WorkshopFiscalConfigView(APIView):
    """Consulta e atualização da configuração fiscal da oficina (Admin/Gerente)."""

    permission_classes = [CanManageFiscalConfig]

    def _get_workshop(self, request):
        workshop = tenant_of(request.user)
        if workshop is None:
            raise NotFound("Usuário da plataforma não possui oficina associada.")
        return workshop

    def get(self, request):
        config = get_or_create_fiscal_config(self._get_workshop(request))
        return Response(WorkshopFiscalConfigSerializer(config).data)

    def put(self, request):
        config = get_or_create_fiscal_config(self._get_workshop(request))
        serializer = WorkshopFiscalConfigSerializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def patch(self, request):
        return self.put(request)


class WorkshopCertificateUploadView(APIView):
    """Upload do Certificado Digital A1 (.pfx/.p12) da oficina (Admin/Gerente)."""

    permission_classes = [CanManageFiscalConfig]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        workshop = tenant_of(request.user)
        if workshop is None:
            raise NotFound("Usuário da plataforma não possui oficina associada.")

        serializer = CertificateUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        cert_file = serializer.validated_data["certificate"]
        password = serializer.validated_data["password"]
        config = upload_workshop_certificate(
            workshop=workshop,
            pfx_bytes=cert_file.read(),
            password=password,
            filename=cert_file.name,
        )
        return Response(WorkshopFiscalConfigSerializer(config).data)


class WorkshopMockCertificateView(APIView):
    """Gera um certificado simulado (somente quando o provedor ativo é MOCK)."""

    permission_classes = [CanManageFiscalConfig]

    def post(self, request):
        workshop = tenant_of(request.user)
        if workshop is None:
            raise NotFound("Usuário da plataforma não possui oficina associada.")

        config = get_or_create_fiscal_config(workshop)
        if config.provider != FiscalProviderType.MOCK:
            return Response(
                {"detail": "Certificado simulado só está disponível no modo Simulador (Mock)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated = upload_workshop_certificate(
            workshop=workshop,
            pfx_bytes=b"MOCK-A1-CERTIFICATE",
            password="mock",
            filename="certificado-simulado-mock.pfx",
        )
        return Response(WorkshopFiscalConfigSerializer(updated).data)


class FiscalDocumentViewSet(TenantViewSetMixin, viewsets.ReadOnlyModelViewSet):
    queryset = FiscalDocument.objects.select_related(
        "client", "service_order", "sale", "created_by", "workshop"
    ).all()
    serializer_class = FiscalDocumentSerializer
    permission_classes = [CanManageFiscalDocuments]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["document_type", "status", "environment", "provider", "service_order", "sale"]
    search_fields = ["number", "access_key", "protocol", "client__name"]
    ordering_fields = ["created_at", "issued_at", "number", "total_amount"]
    ordering = ["-created_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        date_from = self.request.query_params.get("date_from")
        date_to = self.request.query_params.get("date_to")
        tz = _resolve_tz(self.request.query_params.get("tz"))

        if date_from:
            try:
                start_date = datetime.strptime(date_from, "%Y-%m-%d").date()
                start_dt = datetime.combine(start_date, time.min, tzinfo=tz)
                queryset = queryset.filter(created_at__gte=start_dt)
            except ValueError:
                pass

        if date_to:
            try:
                end_date = datetime.strptime(date_to, "%Y-%m-%d").date()
                end_dt = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=tz)
                queryset = queryset.filter(created_at__lt=end_dt)
            except ValueError:
                pass

        return queryset

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        authorized = qs.filter(status=FiscalDocumentStatus.AUTHORIZED)

        by_type = {}
        for doc_type in FiscalDocumentType.values:
            agg = authorized.filter(document_type=doc_type).aggregate(
                total=Sum("total_amount"), count=Count("id")
            )
            by_type[doc_type] = {
                "count": agg["count"] or 0,
                "total": f"{(agg['total'] or 0):.2f}",
            }

        counts = qs.values("status").annotate(count=Count("id"))
        status_counts = {row["status"]: row["count"] for row in counts}
        total_authorized = authorized.aggregate(total=Sum("total_amount"))["total"] or 0

        return Response(
            {
                "total_authorized_amount": f"{total_authorized:.2f}",
                "by_type": by_type,
                "status_counts": {
                    "AUTHORIZED": status_counts.get(FiscalDocumentStatus.AUTHORIZED, 0),
                    "PROCESSING": status_counts.get(FiscalDocumentStatus.PROCESSING, 0),
                    "REJECTED": status_counts.get(FiscalDocumentStatus.REJECTED, 0),
                    "CANCELLED": status_counts.get(FiscalDocumentStatus.CANCELLED, 0),
                },
            }
        )

    @action(detail=False, methods=["post"], url_path="emit")
    def emit(self, request):
        workshop = tenant_of(request.user)
        if workshop is None:
            raise NotFound("Usuário da plataforma não possui oficina associada.")
        serializer = FiscalEmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        service_order = None
        sale = None
        if serializer.validated_data.get("service_order_id"):
            service_order = get_object_or_404(
                ServiceOrder.objects.select_related("client", "client__address"),
                pk=serializer.validated_data["service_order_id"],
                workshop=workshop,
            )
        if serializer.validated_data.get("sale_id"):
            sale = get_object_or_404(
                Sale.objects.select_related("client", "client__address"),
                pk=serializer.validated_data["sale_id"],
                workshop=workshop,
            )

        document = emit_fiscal_document(
            workshop=workshop,
            user=request.user,
            document_type=serializer.validated_data["document_type"],
            service_order=service_order,
            sale=sale,
        )
        return Response(
            FiscalDocumentSerializer(document).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="sync")
    def sync(self, request, pk=None):
        document = self.get_object()
        updated = sync_fiscal_document(document)
        return Response(FiscalDocumentSerializer(updated).data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        document = self.get_object()
        serializer = FiscalCancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = cancel_fiscal_document(document, serializer.validated_data["reason"])
        return Response(FiscalDocumentSerializer(updated).data)

    @action(detail=True, methods=["get"], url_path="pdf")
    def pdf(self, request, pk=None):
        document = self.get_object()
        provider = get_fiscal_provider(document.provider)
        content = provider.download_pdf(document)
        filename = f"{document.document_type.lower()}-{document.number or document.id}.pdf"
        response = HttpResponse(content, content_type="application/pdf")
        response["Content-Disposition"] = f'inline; filename="{filename}"'
        return response

    @action(detail=True, methods=["get"], url_path="xml")
    def xml(self, request, pk=None):
        document = self.get_object()
        provider = get_fiscal_provider(document.provider)
        content = provider.download_xml(document)
        filename = f"{document.document_type.lower()}-{document.number or document.id}.xml"
        response = HttpResponse(content, content_type="application/xml; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response


class FiscalWebhookView(APIView):
    """Endpoint genérico de webhook para provedores fiscais com validação de token e idempotência."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        expected_token = getattr(settings, "FISCAL_WEBHOOK_TOKEN", "")
        received_token = request.headers.get("X-Fiscal-Webhook-Token", "")
        if expected_token and not hmac.compare_digest(received_token, expected_token):
            raise PermissionDenied("Token de webhook inválido.")

        event_id = str(request.data.get("event_id") or "").strip()
        event_type = str(request.data.get("event_type") or "UNKNOWN").strip()
        provider = str(request.data.get("provider") or FiscalProviderType.MOCK).strip()

        if not event_id:
            return Response(
                {"detail": "event_id é obrigatório."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        _, created = FiscalWebhookEvent.objects.get_or_create(
            event_id=event_id,
            defaults={
                "provider": provider if provider in FiscalProviderType.values else FiscalProviderType.MOCK,
                "event_type": event_type[:64],
                "payload": request.data,
            },
        )
        if not created:
            return Response({"status": "already_processed"})

        reference = request.data.get("provider_reference")
        new_status = request.data.get("status")
        if reference and new_status in FiscalDocumentStatus.values:
            doc = FiscalDocument.objects.filter(provider_reference=reference).first()
            if doc and doc.status != FiscalDocumentStatus.CANCELLED:
                doc.status = new_status
                if request.data.get("error_message"):
                    doc.error_message = str(request.data["error_message"])
                doc.save(update_fields=["status", "error_message", "updated_at"])

        return Response({"status": "processed"})
