"""Camada de serviço fiscal: validações, montagem do payload canônico e emissão/cancelamento."""

from decimal import Decimal, ROUND_HALF_UP
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core.models import Workshop
from core.validators import normalize_digits
from fiscal.models import (
    FiscalDocument,
    FiscalDocumentStatus,
    FiscalDocumentType,
    FiscalProviderType,
    WorkshopFiscalConfig,
)
from fiscal.providers import get_fiscal_provider
from fiscal.providers.base import FiscalProviderError
from fiscal.providers.schemas import (
    AddressFiscal,
    CanonicalFiscalPayload,
    EmitterData,
    PaymentItemFiscal,
    ProductItemFiscal,
    RecipientData,
    ServiceItemFiscal,
)


def _quantize(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def get_or_create_fiscal_config(workshop: Workshop) -> WorkshopFiscalConfig:
    config, _ = WorkshopFiscalConfig.objects.get_or_create(
        workshop=workshop,
        defaults={
            "legal_name": workshop.name,
            "trade_name": workshop.name,
            "provider": FiscalProviderType.MOCK,
        },
    )
    return config


def _build_address_fiscal(address) -> AddressFiscal | None:
    if address is None:
        return None
    return AddressFiscal(
        cep=normalize_digits(address.cep or ""),
        street=address.street,
        number=address.number,
        neighborhood=address.neighborhood,
        city=address.city,
        state=address.state,
        ibge_code=normalize_digits(address.ibge_code or "") or None,
        complement=address.complement,
    )


def _build_emitter_data(workshop: Workshop, config: WorkshopFiscalConfig) -> EmitterData:
    return EmitterData(
        cnpj=normalize_digits(workshop.cnpj or ""),
        legal_name=(config.legal_name or workshop.name).strip(),
        trade_name=(config.trade_name or workshop.name).strip(),
        tax_regime=config.tax_regime,
        state_registration=(config.state_registration or "").strip() or None,
        municipal_registration=(config.municipal_registration or "").strip() or None,
        cnae=normalize_digits(config.cnae or "") or None,
        email=workshop.email,
        phone=str(workshop.phone) if workshop.phone else None,
        address=_build_address_fiscal(workshop.address),
    )


def _build_recipient_data(client) -> RecipientData | None:
    if client is None:
        return None
    return RecipientData(
        name=client.name,
        document=normalize_digits(client.document or "") or None,
        email=client.email,
        phone=str(client.phone) if client.phone else None,
        address=_build_address_fiscal(client.address),
    )


def upload_workshop_certificate(
    *,
    workshop: Workshop,
    pfx_bytes: bytes,
    password: str,
    filename: str,
) -> WorkshopFiscalConfig:
    config = get_or_create_fiscal_config(workshop)
    emitter = _build_emitter_data(workshop, config)
    provider = get_fiscal_provider(config.provider)

    try:
        result = provider.upload_certificate(emitter, pfx_bytes, password, filename)
    except FiscalProviderError as exc:
        raise ValidationError({"certificate": str(exc)}) from exc

    config.certificate_filename = filename[:255]
    config.certificate_subject = result.subject[:255]
    config.certificate_expires_at = result.expires_at
    config.certificate_uploaded_at = timezone.now()
    config.provider_company_synced = result.synced
    config.save(
        update_fields=[
            "certificate_filename",
            "certificate_subject",
            "certificate_expires_at",
            "certificate_uploaded_at",
            "provider_company_synced",
            "updated_at",
        ]
    )
    return config


def _validate_emitter_prerequisites(
    workshop: Workshop,
    config: WorkshopFiscalConfig,
    document_type: str,
    provider_code: str,
) -> None:
    errors: list[str] = []

    if not config.is_enabled:
        errors.append("A emissão fiscal está desativada nas Configurações Fiscais da oficina.")

    cnpj = normalize_digits(workshop.cnpj or "")
    if len(cnpj) != 14:
        errors.append("Cadastre um CNPJ válido da oficina em Configurações → Oficina.")

    if not (config.legal_name or workshop.name).strip():
        errors.append("Informe a Razão Social da oficina em Configurações → Fiscal.")

    if workshop.address is None:
        errors.append("Cadastre o endereço completo da oficina em Configurações → Oficina.")
    elif provider_code != FiscalProviderType.MOCK and not workshop.address.ibge_code:
        errors.append("Informe o código IBGE do município no endereço da oficina.")

    if not config.certificate_expires_at:
        errors.append("Envie o Certificado Digital A1 em Configurações → Fiscal.")
    elif config.certificate_expires_at <= timezone.now():
        errors.append("O Certificado Digital A1 está vencido. Envie um certificado válido.")

    if document_type in (FiscalDocumentType.NFE, FiscalDocumentType.NFCE):
        if not (config.state_registration or "").strip():
            errors.append("Informe a Inscrição Estadual (IE) em Configurações → Fiscal.")

    if document_type == FiscalDocumentType.NFCE:
        if not (config.csc_id or "").strip() or not (config.csc_token or "").strip():
            errors.append("Informe o ID do CSC e o Código CSC para emissão de NFC-e.")

    if document_type == FiscalDocumentType.NFSE:
        if not (config.municipal_registration or "").strip():
            errors.append("Informe a Inscrição Municipal (IM) em Configurações → Fiscal.")

    if errors:
        raise ValidationError({"detail": " ".join(errors), "errors": errors})


def _validate_no_active_duplicate(*, document_type: str, service_order=None, sale=None) -> None:
    active_statuses = (FiscalDocumentStatus.PROCESSING, FiscalDocumentStatus.AUTHORIZED)
    if document_type == FiscalDocumentType.NFSE:
        types_to_check = (FiscalDocumentType.NFSE,)
        label = "NFS-e"
    else:
        types_to_check = (FiscalDocumentType.NFE, FiscalDocumentType.NFCE)
        label = "NF-e/NFC-e"

    qs = FiscalDocument.objects.filter(
        document_type__in=types_to_check,
        status__in=active_statuses,
    )
    if service_order is not None:
        qs = qs.filter(service_order=service_order)
    if sale is not None:
        qs = qs.filter(sale=sale)

    if qs.exists():
        raise ValidationError(
            f"Já existe uma {label} ativa para este lançamento. Cancele a nota anterior antes de emitir outra."
        )


def _extract_product_items(source_items) -> tuple[list[ProductItemFiscal], Decimal]:
    items: list[ProductItemFiscal] = []
    missing_ncm: list[str] = []
    subtotal = Decimal("0.00")

    for row in source_items:
        prod = row.product
        ncm = normalize_digits(prod.ncm or "")
        cfop = normalize_digits(prod.cfop or "5102")
        if len(ncm) != 8:
            missing_ncm.append(prod.name)
            continue
        if len(cfop) != 4:
            cfop = "5102"

        line_total = _quantize(Decimal(str(row.total_price)))
        subtotal += line_total
        items.append(
            ProductItemFiscal(
                code=prod.reference_code or str(prod.id)[:8],
                name=prod.name,
                ncm=ncm,
                cest=normalize_digits(prod.cest or "") or None,
                cfop=cfop,
                csosn=(prod.csosn or "102").strip(),
                origin=(prod.origin or "0").strip()[:1],
                unit=(prod.unit or "UN").strip().upper()[:6],
                quantity=int(row.quantity),
                unit_price=_quantize(Decimal(str(row.price))),
                discount=_quantize(Decimal(str(row.discount or 0))),
                total_price=line_total,
            )
        )

    if missing_ncm:
        names = ", ".join(missing_ncm[:5])
        raise ValidationError(
            f"Os seguintes produtos não possuem NCM válido (8 dígitos): {names}."
        )
    return items, subtotal


def _extract_service_items(source_items) -> tuple[list[ServiceItemFiscal], Decimal]:
    items: list[ServiceItemFiscal] = []
    subtotal = Decimal("0.00")

    for row in source_items:
        svc = row.service
        line_total = _quantize(Decimal(str(row.total_price)))
        subtotal += line_total
        items.append(
            ServiceItemFiscal(
                code=str(svc.id)[:8],
                name=svc.name,
                lc116_code=(svc.lc116_code or "14.01").strip(),
                municipal_service_code=(svc.municipal_service_code or "").strip() or None,
                iss_rate=_quantize(Decimal(str(svc.iss_rate or 0))),
                price=_quantize(Decimal(str(row.price))),
                discount=_quantize(Decimal(str(row.discount or 0))),
                total_price=line_total,
            )
        )
    return items, subtotal


@transaction.atomic
def emit_fiscal_document(
    *,
    workshop: Workshop,
    user,
    document_type: str,
    service_order=None,
    sale=None,
) -> FiscalDocument:
    if (service_order is None and sale is None) or (service_order is not None and sale is not None):
        raise ValidationError("Informe exatamente uma Ordem de Serviço ou uma Venda.")

    if document_type not in FiscalDocumentType.values:
        raise ValidationError("Tipo de documento fiscal inválido.")

    if sale is not None:
        if sale.workshop_id != workshop.id:
            raise ValidationError("Venda não pertence a esta oficina.")
        if sale.status == "CANCELLED":
            raise ValidationError("Não é possível emitir nota fiscal para uma venda cancelada.")
        if document_type == FiscalDocumentType.NFSE:
            raise ValidationError("Vendas de produtos não emitem NFS-e. Utilize NFC-e ou NF-e.")
        client = sale.client
        source_label = f"Venda #{sale.number}"
        source_discount = _quantize(Decimal(str(sale.discount or 0)))
        payments = [
            PaymentItemFiscal(method=p.method, amount=_quantize(Decimal(str(p.amount))))
            for p in sale.payments.all()
        ]
    else:
        if service_order.workshop_id != workshop.id:
            raise ValidationError("Ordem de Serviço não pertence a esta oficina.")
        if service_order.status == "CANCELLED":
            raise ValidationError("Não é possível emitir nota fiscal para uma OS cancelada.")
        client = service_order.client
        source_label = f"OS #{service_order.number}"
        source_discount = _quantize(Decimal(str(service_order.discount or 0)))
        payments = [
            PaymentItemFiscal(method=p.method, amount=_quantize(Decimal(str(p.amount))))
            for p in service_order.payments.all()
        ]

    config = WorkshopFiscalConfig.objects.select_for_update().filter(workshop=workshop).first()
    if config is None:
        config = get_or_create_fiscal_config(workshop)

    provider_code = config.resolve_provider(document_type)
    _validate_emitter_prerequisites(workshop, config, document_type, provider_code)
    _validate_no_active_duplicate(
        document_type=document_type,
        service_order=service_order,
        sale=sale,
    )

    recipient = _build_recipient_data(client)
    products: list[ProductItemFiscal] = []
    services: list[ServiceItemFiscal] = []

    if document_type in (FiscalDocumentType.NFE, FiscalDocumentType.NFCE):
        if document_type == FiscalDocumentType.NFE:
            if not recipient or not recipient.document:
                raise ValidationError("Para emitir NF-e, o cliente precisa ter CPF ou CNPJ cadastrado.")
            if not recipient.address:
                raise ValidationError("Para emitir NF-e, o cliente precisa ter endereço cadastrado.")

        raw_products = list(
            (sale.products if sale is not None else service_order.products).select_related("product")
        )
        if not raw_products:
            raise ValidationError(f"{source_label} não possui produtos/peças para emitir {document_type}.")
        products, items_subtotal = _extract_product_items(raw_products)

        # Em OS mista (serviços + peças), aplica desconto proporcional às peças
        if service_order is not None:
            services_subtotal = sum(
                (Decimal(str(s.total_price)) for s in service_order.services.all()),
                Decimal("0.00"),
            )
            gross = items_subtotal + services_subtotal
            applicable_discount = (
                _quantize(source_discount * (items_subtotal / gross))
                if gross > 0 and source_discount > 0
                else Decimal("0.00")
            )
        else:
            applicable_discount = min(source_discount, items_subtotal)

        total_amount = max(Decimal("0.00"), _quantize(items_subtotal - applicable_discount))
        series = str(
            config.nfe_series if document_type == FiscalDocumentType.NFE else config.nfce_series
        )
        next_number = (
            config.nfe_next_number
            if document_type == FiscalDocumentType.NFE
            else config.nfce_next_number
        )
    else:
        if not recipient or not recipient.document:
            raise ValidationError("Para emitir NFS-e, o cliente precisa ter CPF ou CNPJ cadastrado.")

        raw_services = list(service_order.services.select_related("service"))
        if not raw_services:
            raise ValidationError(f"{source_label} não possui serviços para emitir NFS-e.")
        services, items_subtotal = _extract_service_items(raw_services)

        products_subtotal = sum(
            (Decimal(str(p.total_price)) for p in service_order.products.all()),
            Decimal("0.00"),
        )
        gross = items_subtotal + products_subtotal
        applicable_discount = (
            _quantize(source_discount * (items_subtotal / gross))
            if gross > 0 and source_discount > 0
            else Decimal("0.00")
        )
        total_amount = max(Decimal("0.00"), _quantize(items_subtotal - applicable_discount))
        series = config.nfse_rps_series or "RPS"
        next_number = config.nfse_next_rps_number

    if total_amount <= 0:
        raise ValidationError("O valor total da nota fiscal deve ser maior que zero.")

    document = FiscalDocument.objects.create(
        workshop=workshop,
        document_type=document_type,
        status=FiscalDocumentStatus.PROCESSING,
        environment=config.environment,
        provider=provider_code,
        service_order=service_order,
        sale=sale,
        client=client,
        number=next_number,
        series=series,
        total_amount=total_amount,
        created_by=user,
    )

    payload = CanonicalFiscalPayload(
        document_type=document_type,
        environment=config.environment,
        number=next_number,
        series=series,
        reference=str(document.id),
        emitter=_build_emitter_data(workshop, config),
        recipient=recipient,
        total_amount=total_amount,
        discount_amount=applicable_discount,
        products=products,
        services=services,
        payments=payments,
        notes=f"Referente a {source_label}",
        csc_id=config.csc_id,
        csc_token=config.csc_token,
    )
    document.payload_snapshot = payload.to_dict()

    provider = get_fiscal_provider(provider_code)
    try:
        result = provider.emit(payload)
    except FiscalProviderError as exc:
        document.status = FiscalDocumentStatus.REJECTED
        document.error_message = str(exc)
        document.save(update_fields=["status", "error_message", "payload_snapshot", "updated_at"])
        raise ValidationError({"detail": str(exc)}) from exc

    document.status = result.status
    document.provider_reference = result.provider_reference
    if result.number is not None:
        document.number = result.number
    if result.series is not None:
        document.series = result.series
    document.access_key = result.access_key
    document.protocol = result.protocol
    document.verification_code = result.verification_code
    document.issued_at = result.issued_at or timezone.now()
    document.xml_content = result.xml_content
    document.xml_url = result.xml_url
    document.pdf_url = result.pdf_url
    document.error_message = result.error_message
    document.response_snapshot = result.raw_response
    document.save()

    if result.status in (FiscalDocumentStatus.AUTHORIZED, FiscalDocumentStatus.PROCESSING):
        if document_type == FiscalDocumentType.NFE:
            config.nfe_next_number = next_number + 1
            config.save(update_fields=["nfe_next_number", "updated_at"])
        elif document_type == FiscalDocumentType.NFCE:
            config.nfce_next_number = next_number + 1
            config.save(update_fields=["nfce_next_number", "updated_at"])
        else:
            config.nfse_next_rps_number = next_number + 1
            config.save(update_fields=["nfse_next_rps_number", "updated_at"])

    return document


@transaction.atomic
def sync_fiscal_document(document: FiscalDocument) -> FiscalDocument:
    if not document.provider_reference:
        return document

    provider = get_fiscal_provider(document.provider)
    try:
        result = provider.query_document(document.document_type, document.provider_reference)
    except FiscalProviderError as exc:
        raise ValidationError({"detail": str(exc)}) from exc

    if document.status != FiscalDocumentStatus.CANCELLED:
        document.status = result.status
    if result.protocol:
        document.protocol = result.protocol
    if result.access_key:
        document.access_key = result.access_key
    if result.verification_code:
        document.verification_code = result.verification_code
    if result.xml_content:
        document.xml_content = result.xml_content
    if result.xml_url:
        document.xml_url = result.xml_url
    if result.pdf_url:
        document.pdf_url = result.pdf_url
    if result.error_message:
        document.error_message = result.error_message
    if result.raw_response:
        document.response_snapshot = {**(document.response_snapshot or {}), "sync": result.raw_response}
    document.save()
    return document


@transaction.atomic
def cancel_fiscal_document(document: FiscalDocument, reason: str) -> FiscalDocument:
    cleaned = (reason or "").strip()
    if len(cleaned) < 15:
        raise ValidationError(
            {"reason": "A justificativa de cancelamento deve ter no mínimo 15 caracteres."}
        )
    if document.status != FiscalDocumentStatus.AUTHORIZED:
        raise ValidationError("Apenas documentos fiscais autorizados podem ser cancelados.")

    provider = get_fiscal_provider(document.provider)
    try:
        result = provider.cancel_document(
            document.document_type,
            document.provider_reference or str(document.id),
            cleaned,
        )
    except FiscalProviderError as exc:
        raise ValidationError({"detail": str(exc)}) from exc

    document.status = FiscalDocumentStatus.CANCELLED
    document.cancelled_at = timezone.now()
    document.cancellation_reason = cleaned[:255]
    if result.protocol:
        document.protocol = result.protocol
    document.response_snapshot = {**(document.response_snapshot or {}), "cancel": result.raw_response}
    document.save()
    return document
