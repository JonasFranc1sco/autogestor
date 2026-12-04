"""Interface abstrata que todo provedor fiscal deve implementar."""

from abc import ABC, abstractmethod
from typing import Any

from .schemas import (
    CanonicalFiscalPayload,
    CertificateUploadResult,
    EmitterData,
    FiscalProviderResult,
)


class FiscalProviderError(Exception):
    """Erro padronizado retornado pela camada de provedores fiscais."""


class BaseFiscalProvider(ABC):
    provider_code: str = ""

    @abstractmethod
    def sync_company(self, emitter: EmitterData) -> dict[str, Any]:
        """Sincroniza dados cadastrais do emitente no provedor externo."""

    @abstractmethod
    def upload_certificate(
        self,
        emitter: EmitterData,
        pfx_bytes: bytes,
        password: str,
        filename: str,
    ) -> CertificateUploadResult:
        """Valida/envia o Certificado Digital A1 da oficina."""

    @abstractmethod
    def emit_nfe(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        """Emite NF-e (Modelo 55 — Produtos)."""

    @abstractmethod
    def emit_nfce(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        """Emite NFC-e (Modelo 65 — Consumidor)."""

    @abstractmethod
    def emit_nfse(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        """Emite NFS-e (Serviços)."""

    def emit(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        if payload.document_type == "NFE":
            return self.emit_nfe(payload)
        if payload.document_type == "NFCE":
            return self.emit_nfce(payload)
        if payload.document_type == "NFSE":
            return self.emit_nfse(payload)
        raise FiscalProviderError(f"Tipo de documento não suportado: {payload.document_type}")

    @abstractmethod
    def query_document(self, document_type: str, provider_reference: str) -> FiscalProviderResult:
        """Consulta o status atualizado de um documento fiscal no provedor."""

    @abstractmethod
    def cancel_document(
        self,
        document_type: str,
        provider_reference: str,
        reason: str,
    ) -> FiscalProviderResult:
        """Solicita o cancelamento de um documento fiscal autorizado."""

    @abstractmethod
    def download_pdf(self, document) -> bytes:
        """Retorna os bytes do PDF (DANFE / DANFCE / DANFSE)."""

    @abstractmethod
    def download_xml(self, document) -> bytes:
        """Retorna os bytes do XML autorizado."""
