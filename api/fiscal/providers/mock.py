"""Provedor fiscal simulado (Mock) para desenvolvimento, testes e homologação local.

Implementa integralmente o contrato BaseFiscalProvider sem chamadas de rede nem
dependência de Certificado Digital real, gerando chaves de acesso com DV válido,
XML de homologação e PDF legível (DANFE/DANFCE/DANFSE simulado).
"""

from datetime import timedelta
import hashlib
import random
from typing import Any
from xml.sax.saxutils import escape

from django.utils import timezone

from fiscal.models import FiscalDocumentStatus, FiscalProviderType
from .base import BaseFiscalProvider, FiscalProviderError
from .schemas import (
    CanonicalFiscalPayload,
    CertificateUploadResult,
    EmitterData,
    FiscalProviderResult,
)

UF_IBGE_CODES = {
    "RO": "11", "AC": "12", "AM": "13", "RR": "14", "PA": "15", "AP": "16", "TO": "17",
    "MA": "21", "PI": "22", "CE": "23", "RN": "24", "PB": "25", "PE": "26", "AL": "27",
    "SE": "28", "BA": "29", "MG": "31", "ES": "32", "RJ": "33", "SP": "35", "PR": "41",
    "SC": "42", "RS": "43", "MS": "50", "MT": "51", "GO": "52", "DF": "53",
}


def _mod11_dv(digits: str) -> str:
    weight = 2
    total = 0
    for ch in reversed(digits):
        total += int(ch) * weight
        weight = 2 if weight == 9 else weight + 1
    remainder = total % 11
    dv = 0 if remainder in (0, 1) else 11 - remainder
    return str(dv)


def _generate_access_key(payload: CanonicalFiscalPayload, model_code: str) -> str:
    now = timezone.now()
    state = (payload.emitter.address.state if payload.emitter.address else "SP").upper()
    cuf = UF_IBGE_CODES.get(state, "35")
    aamm = now.strftime("%y%m")
    cnpj = "".join(ch for ch in payload.emitter.cnpj if ch.isdigit()).zfill(14)[:14]
    serie = "".join(ch for ch in str(payload.series) if ch.isdigit()).zfill(3)[-3:]
    nnf = str(payload.number).zfill(9)[-9:]
    tp_emis = "1"
    cnf = str(random.randint(10000000, 99999999))
    base = f"{cuf}{aamm}{cnpj}{model_code}{serie}{nnf}{tp_emis}{cnf}"
    return f"{base}{_mod11_dv(base)}"


def _build_mock_nfe_xml(payload: CanonicalFiscalPayload, access_key: str, protocol: str, model_code: str) -> str:
    items_xml = []
    for idx, item in enumerate(payload.products, start=1):
        items_xml.append(
            f'<det nItem="{idx}">'
            f"<prod>"
            f"<cProd>{escape(item.code)}</cProd>"
            f"<xProd>{escape(item.name)}</xProd>"
            f"<NCM>{escape(item.ncm)}</NCM>"
            f"<CFOP>{escape(item.cfop)}</CFOP>"
            f"<uCom>{escape(item.unit)}</uCom>"
            f"<qCom>{item.quantity}</qCom>"
            f"<vUnCom>{item.unit_price:.2f}</vUnCom>"
            f"<vProd>{item.total_price:.2f}</vProd>"
            f"</prod>"
            f"</det>"
        )
    recipient_xml = ""
    if payload.recipient:
        doc_tag = "CNPJ" if payload.recipient.document and len(payload.recipient.document) == 14 else "CPF"
        doc_part = (
            f"<{doc_tag}>{escape(payload.recipient.document)}</{doc_tag}>"
            if payload.recipient.document
            else ""
        )
        recipient_xml = f"<dest>{doc_part}<xNome>{escape(payload.recipient.name)}</xNome></dest>"

    tp_amb = "1" if payload.environment == "PRODUCTION" else "2"
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">'
        "<NFe>"
        f'<infNFe Id="NFe{access_key}" versao="4.00">'
        f"<ide><mod>{model_code}</mod><serie>{escape(str(payload.series))}</serie>"
        f"<nNF>{payload.number}</nNF><tpAmb>{tp_amb}</tpAmb></ide>"
        f"<emit><CNPJ>{escape(payload.emitter.cnpj)}</CNPJ>"
        f"<xNome>{escape(payload.emitter.legal_name)}</xNome></emit>"
        f"{recipient_xml}"
        f"{''.join(items_xml)}"
        f"<total><ICMSTot><vNF>{payload.total_amount:.2f}</vNF></ICMSTot></total>"
        "</infNFe>"
        "</NFe>"
        f"<protNFe><infProt><chNFe>{access_key}</chNFe><nProt>{protocol}</nProt>"
        "<cStat>100</cStat><xMotivo>Autorizado o uso (Simulador Mock — sem valor fiscal)</xMotivo>"
        "</infProt></protNFe>"
        "</nfeProc>"
    )


def _build_mock_nfse_xml(payload: CanonicalFiscalPayload, verification_code: str) -> str:
    descriptions = "; ".join(
        f"{item.name} (LC116 {item.lc116_code}) R$ {item.total_price:.2f}"
        for item in payload.services
    )
    recipient_name = payload.recipient.name if payload.recipient else "Consumidor Final"
    recipient_doc = (payload.recipient.document or "") if payload.recipient else ""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">'
        "<Nfse><InfNfse>"
        f"<Numero>{payload.number}</Numero>"
        f"<CodigoVerificacao>{escape(verification_code)}</CodigoVerificacao>"
        f"<DataEmissao>{timezone.now().isoformat()}</DataEmissao>"
        f"<PrestadorServico><IdentificacaoPrestador><Cnpj>{escape(payload.emitter.cnpj)}</Cnpj>"
        f"</IdentificacaoPrestador><RazaoSocial>{escape(payload.emitter.legal_name)}</RazaoSocial></PrestadorServico>"
        f"<TomadorServico><IdentificacaoTomador><CpfCnpj>{escape(recipient_doc)}</CpfCnpj></IdentificacaoTomador>"
        f"<RazaoSocial>{escape(recipient_name)}</RazaoSocial></TomadorServico>"
        f"<Servico><Valores><ValorServicos>{payload.total_amount:.2f}</ValorServicos></Valores>"
        f"<Discriminacao>{escape(descriptions)}</Discriminacao></Servico>"
        "<OutrasInformacoes>Documento gerado em modo Simulador Mock — SEM VALOR FISCAL</OutrasInformacoes>"
        "</InfNfse></Nfse>"
        "</CompNfse>"
    )


def _pdf_escape(text: str) -> str:
    # Mantém caracteres ASCII/Latin-1 seguros para fonte padrão Helvetica do PDF 1.4
    safe = text.encode("latin-1", errors="replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_simple_pdf(lines: list[str]) -> bytes:
    """Gera um PDF 1.4 válido sem dependências externas para visualização do DANFE/DANFCE/DANFSE mock."""
    content_ops = ["BT", "/F1 11 Tf", "50 780 Td", "16 TL"]
    for idx, line in enumerate(lines):
        if idx == 0:
            content_ops.append("/F1 14 Tf")
            content_ops.append(f"({_pdf_escape(line)}) Tj")
            content_ops.append("/F1 10 Tf")
        else:
            content_ops.append(f"T* ({_pdf_escape(line)}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1")

    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        (
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n"
        ),
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        (
            f"5 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream endobj\n"
        ),
    ]

    header = b"%PDF-1.4\n"
    offsets = []
    body = bytearray(header)
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)

    xref_offset = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    body.extend(b"0000000000 65535 f \n")
    for offset in offsets:
        body.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))

    body.extend(
        (
            f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("latin-1")
    )
    return bytes(body)


class MockFiscalProvider(BaseFiscalProvider):
    provider_code = FiscalProviderType.MOCK

    def sync_company(self, emitter: EmitterData) -> dict[str, Any]:
        return {
            "synced": True,
            "provider": self.provider_code,
            "cnpj": emitter.cnpj,
        }

    def upload_certificate(
        self,
        emitter: EmitterData,
        pfx_bytes: bytes,
        password: str,
        filename: str,
    ) -> CertificateUploadResult:
        if not pfx_bytes:
            raise FiscalProviderError("Arquivo do certificado está vazio.")
        if not password or not password.strip():
            raise FiscalProviderError("Informe a senha do certificado digital.")
        return CertificateUploadResult(
            subject=f"CN={emitter.legal_name or 'OFICINA SIMULADA'}:{emitter.cnpj or '00000000000000'} (MOCK)",
            expires_at=timezone.now() + timedelta(days=365),
            synced=True,
        )

    def emit_nfe(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        access_key = _generate_access_key(payload, "55")
        protocol = f"135{timezone.now().strftime('%y%m%d%H%M%S')}{random.randint(10, 99)}"
        xml_content = _build_mock_nfe_xml(payload, access_key, protocol, "55")
        return FiscalProviderResult(
            status=FiscalDocumentStatus.AUTHORIZED,
            provider_reference=f"mock-nfe-{payload.reference}",
            number=payload.number,
            series=str(payload.series),
            access_key=access_key,
            protocol=protocol,
            issued_at=timezone.now(),
            xml_content=xml_content,
            raw_response={
                "mock": True,
                "cStat": "100",
                "xMotivo": "Autorizado o uso da NF-e (Simulador Mock)",
                "chNFe": access_key,
                "nProt": protocol,
            },
        )

    def emit_nfce(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        access_key = _generate_access_key(payload, "65")
        protocol = f"165{timezone.now().strftime('%y%m%d%H%M%S')}{random.randint(10, 99)}"
        xml_content = _build_mock_nfe_xml(payload, access_key, protocol, "65")
        return FiscalProviderResult(
            status=FiscalDocumentStatus.AUTHORIZED,
            provider_reference=f"mock-nfce-{payload.reference}",
            number=payload.number,
            series=str(payload.series),
            access_key=access_key,
            protocol=protocol,
            issued_at=timezone.now(),
            xml_content=xml_content,
            raw_response={
                "mock": True,
                "cStat": "100",
                "xMotivo": "Autorizado o uso da NFC-e (Simulador Mock)",
                "chNFe": access_key,
                "nProt": protocol,
            },
        )

    def emit_nfse(self, payload: CanonicalFiscalPayload) -> FiscalProviderResult:
        seed = f"{payload.reference}-{payload.number}-{timezone.now().timestamp()}".encode()
        verification_code = hashlib.sha1(seed).hexdigest()[:8].upper()
        xml_content = _build_mock_nfse_xml(payload, verification_code)
        return FiscalProviderResult(
            status=FiscalDocumentStatus.AUTHORIZED,
            provider_reference=f"mock-nfse-{payload.reference}",
            number=payload.number,
            series=str(payload.series),
            protocol=f"NFSE-{payload.number}",
            verification_code=verification_code,
            issued_at=timezone.now(),
            xml_content=xml_content,
            raw_response={
                "mock": True,
                "status": "autorizado",
                "numero": payload.number,
                "codigo_verificacao": verification_code,
            },
        )

    def query_document(self, document_type: str, provider_reference: str) -> FiscalProviderResult:
        return FiscalProviderResult(
            status=FiscalDocumentStatus.AUTHORIZED,
            provider_reference=provider_reference,
            raw_response={"mock": True, "synced": True},
        )

    def cancel_document(
        self,
        document_type: str,
        provider_reference: str,
        reason: str,
    ) -> FiscalProviderResult:
        return FiscalProviderResult(
            status=FiscalDocumentStatus.CANCELLED,
            provider_reference=provider_reference,
            protocol=f"CANC-{timezone.now().strftime('%y%m%d%H%M%S')}",
            raw_response={
                "mock": True,
                "status": "cancelado",
                "justificativa": reason,
            },
        )

    def download_pdf(self, document) -> bytes:
        doc_titles = {
            "NFE": "DANFE — Documento Auxiliar da NF-e (SIMULACAO MOCK)",
            "NFCE": "DANFCE — Documento Auxiliar da NFC-e (SIMULACAO MOCK)",
            "NFSE": "DANFSE — Documento Auxiliar da NFS-e (SIMULACAO MOCK)",
        }
        snapshot = document.payload_snapshot or {}
        emitter = snapshot.get("emitter") or {}
        recipient = snapshot.get("recipient") or {}
        lines = [
            doc_titles.get(document.document_type, "DOCUMENTO FISCAL (MOCK)"),
            "AVISO: GERADO EM MODO SIMULADOR (MOCK) — SEM VALOR FISCAL",
            "------------------------------------------------------------------------",
            f"Emitente: {emitter.get('legal_name') or document.workshop.name}",
            f"CNPJ: {emitter.get('cnpj') or document.workshop.cnpj or 'Nao informado'}",
            f"Tipo: {document.document_type} | Serie: {document.series or '-'} | Numero: {document.number or '-'}",
            f"Status: {document.status} | Ambiente: {document.environment}",
            f"Emitida em: {document.issued_at.strftime('%d/%m/%Y %H:%M:%S') if document.issued_at else '-'}",
        ]
        if document.access_key:
            lines.append(f"Chave de acesso: {document.access_key}")
        if document.protocol:
            lines.append(f"Protocolo: {document.protocol}")
        if document.verification_code:
            lines.append(f"Codigo verificacao: {document.verification_code}")
        lines.append("------------------------------------------------------------------------")
        lines.append(
            f"Destinatario/Tomador: {recipient.get('name') or (document.client.name if document.client else 'Consumidor Final')}"
        )
        if recipient.get("document"):
            lines.append(f"CPF/CNPJ: {recipient['document']}")
        lines.append("------------------------------------------------------------------------")
        for prod in snapshot.get("products") or []:
            lines.append(
                f"PROD: {prod.get('name')} | Qtd {prod.get('quantity')} | NCM {prod.get('ncm')} | R$ {prod.get('total_price')}"
            )
        for svc in snapshot.get("services") or []:
            lines.append(
                f"SERV: {svc.get('name')} | LC116 {svc.get('lc116_code')} | R$ {svc.get('total_price')}"
            )
        lines.append("------------------------------------------------------------------------")
        lines.append(f"VALOR TOTAL: R$ {document.total_amount:.2f}")
        if document.status == FiscalDocumentStatus.CANCELLED and document.cancellation_reason:
            lines.append(f"CANCELADA — Motivo: {document.cancellation_reason}")
        return _build_simple_pdf(lines)

    def download_xml(self, document) -> bytes:
        if document.xml_content:
            return document.xml_content.encode("utf-8")
        return b'<?xml version="1.0" encoding="UTF-8"?><notaFiscal mock="true"/>'
