"""DTOs canônicos internos da camada fiscal do Autogestor.

O domínio de negócio sempre constrói estes dataclasses padronizados; cada adaptador
de provedor externo traduz apenas entre este contrato e a API do gateway escolhido.
"""

from dataclasses import asdict, dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any


@dataclass
class AddressFiscal:
    cep: str
    street: str
    number: str
    neighborhood: str
    city: str
    state: str
    ibge_code: str | None = None
    complement: str | None = None


@dataclass
class EmitterData:
    cnpj: str
    legal_name: str
    trade_name: str
    tax_regime: str
    state_registration: str | None = None
    municipal_registration: str | None = None
    cnae: str | None = None
    email: str | None = None
    phone: str | None = None
    address: AddressFiscal | None = None


@dataclass
class RecipientData:
    name: str
    document: str | None = None
    email: str | None = None
    phone: str | None = None
    address: AddressFiscal | None = None


@dataclass
class ProductItemFiscal:
    code: str
    name: str
    ncm: str
    cfop: str
    csosn: str
    origin: str
    unit: str
    quantity: int
    unit_price: Decimal
    discount: Decimal
    total_price: Decimal
    cest: str | None = None


@dataclass
class ServiceItemFiscal:
    code: str
    name: str
    lc116_code: str
    price: Decimal
    discount: Decimal
    total_price: Decimal
    municipal_service_code: str | None = None
    iss_rate: Decimal = Decimal("0.00")


@dataclass
class PaymentItemFiscal:
    method: str
    amount: Decimal


@dataclass
class CanonicalFiscalPayload:
    document_type: str  # NFE | NFCE | NFSE
    environment: str  # HOMOLOGATION | PRODUCTION
    number: int
    series: str
    reference: str
    emitter: EmitterData
    recipient: RecipientData | None
    total_amount: Decimal
    discount_amount: Decimal
    products: list[ProductItemFiscal] = field(default_factory=list)
    services: list[ServiceItemFiscal] = field(default_factory=list)
    payments: list[PaymentItemFiscal] = field(default_factory=list)
    notes: str | None = None
    csc_id: str | None = None
    csc_token: str | None = None

    def to_dict(self) -> dict[str, Any]:
        def _serialize(obj: Any) -> Any:
            if isinstance(obj, Decimal):
                return f"{obj:.2f}"
            if isinstance(obj, datetime):
                return obj.isoformat()
            if isinstance(obj, dict):
                return {k: _serialize(v) for k, v in obj.items()}
            if isinstance(obj, list):
                return [_serialize(v) for v in obj]
            return obj

        raw = asdict(self)
        # Nunca persistir segredo CSC em snapshot
        raw.pop("csc_token", None)
        return _serialize(raw)


@dataclass
class FiscalProviderResult:
    status: str  # PROCESSING | AUTHORIZED | REJECTED | CANCELLED
    provider_reference: str
    number: int | None = None
    series: str | None = None
    access_key: str | None = None
    protocol: str | None = None
    verification_code: str | None = None
    issued_at: datetime | None = None
    xml_content: str | None = None
    xml_url: str | None = None
    pdf_url: str | None = None
    error_message: str | None = None
    raw_response: dict[str, Any] = field(default_factory=dict)


@dataclass
class CertificateUploadResult:
    subject: str
    expires_at: datetime
    synced: bool = True
