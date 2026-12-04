from decimal import Decimal
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from clients.models import Client
from core.models import Address, Workshop
from fiscal.models import (
    FiscalDocument,
    FiscalDocumentStatus,
    FiscalDocumentType,
    FiscalWebhookEvent,
    WorkshopFiscalConfig,
)
from products.models import Product
from sales.models import Sale, SaleProduct
from service_order.models import ServiceOrder, ServiceOrderProduct, ServiceOrderService
from services.models import Service
from users.models import Role, User
from vehicles.models import Vehicle


class FiscalModuleTests(TestCase):
    def setUp(self):
        self.workshop_address = Address.objects.create(
            cep="78005000",
            street="Av. Getúlio Vargas",
            number="100",
            neighborhood="Centro",
            city="Cuiabá",
            state="MT",
            ibge_code="5103403",
        )
        self.workshop = Workshop.objects.create(
            name="Oficina Modelo",
            cnpj="11222333000181",
            email="fiscal@oficina.com",
            address=self.workshop_address,
        )
        self.other_workshop = Workshop.objects.create(
            name="Outra Oficina",
            cnpj="33444555000170",
        )

        self.admin = User.objects.create_user(
            email="admin@oficina.com",
            full_name="Admin",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.workshop,
        )
        self.manager = User.objects.create_user(
            email="gerente@oficina.com",
            full_name="Gerente",
            password="Password123!",
            role=Role.MANAGER,
            workshop=self.workshop,
        )
        self.attendant = User.objects.create_user(
            email="atendente@oficina.com",
            full_name="Atendente",
            password="Password123!",
            role=Role.ATTENDANT,
            workshop=self.workshop,
        )
        self.mechanic = User.objects.create_user(
            email="mecanico@oficina.com",
            full_name="Mecânico",
            password="Password123!",
            role=Role.MECHANIC,
            workshop=self.workshop,
        )
        self.other_admin = User.objects.create_user(
            email="admin@outra.com",
            full_name="Outro Admin",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.other_workshop,
        )

        self.client_address = Address.objects.create(
            cep="78005100",
            street="Rua das Flores",
            number="45",
            neighborhood="Centro",
            city="Cuiabá",
            state="MT",
            ibge_code="5103403",
        )
        self.customer = Client.objects.create(
            workshop=self.workshop,
            name="Carlos Cliente",
            document="52998224725",
            email="carlos@teste.com",
            address=self.client_address,
        )
        self.vehicle = Vehicle.objects.create(
            workshop=self.workshop,
            owner=self.customer,
            license_plate="BRA2E19",
            brand="Volkswagen",
            model="Gol",
        )
        self.product = Product.objects.create(
            workshop=self.workshop,
            name="Filtro de Óleo",
            reference_code="FO-100",
            cost_price=Decimal("20.00"),
            sale_price=Decimal("50.00"),
            stock_quantity=10,
            ncm="84212300",
            cfop="5102",
            csosn="102",
            unit="UN",
        )
        self.service = Service.objects.create(
            workshop=self.workshop,
            name="Troca de Óleo",
            cost_price=Decimal("30.00"),
            sale_price=Decimal("100.00"),
            lc116_code="14.01",
            iss_rate=Decimal("2.00"),
        )

        self.api = APIClient()
        self.api.force_authenticate(self.admin)

    def _enable_full_mock_config(self):
        res = self.api.put(
            "/api/fiscal/config/",
            {
                "is_enabled": True,
                "environment": "HOMOLOGATION",
                "provider": "MOCK",
                "legal_name": "Oficina Modelo LTDA",
                "trade_name": "Oficina Modelo",
                "state_registration": "134567890",
                "municipal_registration": "987654",
                "cnae": "4520001",
                "csc_id": "000001",
                "csc_token": "SEGREDO-CSC-12345",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data["has_csc_token"])
        self.assertNotIn("csc_token", res.data)

        cert = self.api.post("/api/fiscal/config/mock-certificate/")
        self.assertEqual(cert.status_code, status.HTTP_200_OK, cert.data)
        self.assertTrue(cert.data["certificate_valid"])

    def _create_sale(self, product=None):
        sale = Sale.objects.create(
            workshop=self.workshop,
            client=self.customer,
            total_price=Decimal("100.00"),
        )
        SaleProduct.objects.create(
            sale=sale,
            product=product or self.product,
            quantity=2,
            price=Decimal("50.00"),
            discount=Decimal("0.00"),
        )
        return sale

    def _create_mixed_os(self):
        order = ServiceOrder.objects.create(
            workshop=self.workshop,
            client=self.customer,
            vehicle=self.vehicle,
            discount=Decimal("20.00"),
            total_price=Decimal("180.00"),
        )
        ServiceOrderService.objects.create(
            service_order=order,
            service=self.service,
            price=Decimal("100.00"),
            discount=Decimal("0.00"),
        )
        ServiceOrderProduct.objects.create(
            service_order=order,
            product=self.product,
            quantity=2,
            price=Decimal("50.00"),
            discount=Decimal("0.00"),
        )
        return order

    def test_config_and_certificate_permissions(self):
        for forbidden_user in (self.attendant, self.mechanic):
            self.api.force_authenticate(forbidden_user)
            self.assertEqual(self.api.get("/api/fiscal/config/").status_code, 403)
            self.assertEqual(
                self.api.put("/api/fiscal/config/", {"is_enabled": True}, format="json").status_code,
                403,
            )
            self.assertEqual(
                self.api.post("/api/fiscal/config/mock-certificate/").status_code,
                403,
            )

        self.api.force_authenticate(self.manager)
        self.assertEqual(self.api.get("/api/fiscal/config/").status_code, 200)

        cert_file = SimpleUploadedFile("oficina.pfx", b"fake-pfx-content", content_type="application/x-pkcs12")
        up = self.api.post(
            "/api/fiscal/config/certificate/",
            {"certificate": cert_file, "password": "secret"},
            format="multipart",
        )
        self.assertEqual(up.status_code, 200, up.data)
        self.assertTrue(up.data["has_certificate"])
        self.assertTrue(up.data["certificate_valid"])

    def test_emit_blocked_without_prerequisites_or_ncm(self):
        sale = self._create_sale()
        # Sem habilitar emissão fiscal
        res = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFCE", "sale_id": str(sale.id)},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

        # Habilita config mas produto sem NCM
        self._enable_full_mock_config()
        no_ncm = Product.objects.create(
            workshop=self.workshop,
            name="Parafuso Sem NCM",
            cost_price=Decimal("1.00"),
            sale_price=Decimal("5.00"),
            stock_quantity=5,
            ncm=None,
        )
        sale_no_ncm = self._create_sale(product=no_ncm)
        res2 = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFCE", "sale_id": str(sale_no_ncm.id)},
            format="json",
        )
        self.assertEqual(res2.status_code, 400)

        # Venda não pode emitir NFS-e
        res3 = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFSE", "sale_id": str(sale.id)},
            format="json",
        )
        self.assertEqual(res3.status_code, 400)

    def test_emit_nfce_and_nfe_on_sales_and_download_pdf_xml(self):
        self._enable_full_mock_config()
        sale1 = self._create_sale()
        sale2 = self._create_sale()

        # Atendente pode emitir NFC-e
        self.api.force_authenticate(self.attendant)
        res_nfce = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFCE", "sale_id": str(sale1.id)},
            format="json",
        )
        self.assertEqual(res_nfce.status_code, 201, res_nfce.data)
        self.assertEqual(res_nfce.data["status"], FiscalDocumentStatus.AUTHORIZED)
        self.assertEqual(res_nfce.data["number"], 1)
        self.assertEqual(len(res_nfce.data["access_key"]), 44)

        # Duplicidade bloqueada para a mesma venda
        dup = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFE", "sale_id": str(sale1.id)},
            format="json",
        )
        self.assertEqual(dup.status_code, 400)

        # Emissão de NF-e na venda 2
        res_nfe = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFE", "sale_id": str(sale2.id)},
            format="json",
        )
        self.assertEqual(res_nfe.status_code, 201, res_nfe.data)
        self.assertEqual(res_nfe.data["document_type"], FiscalDocumentType.NFE)
        self.assertEqual(res_nfe.data["number"], 1)

        # Download de PDF e XML
        pdf_resp = self.api.get(f"/api/fiscal/documents/{res_nfce.data['id']}/pdf/")
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
        self.assertTrue(pdf_resp.content.startswith(b"%PDF-1.4"))

        xml_resp = self.api.get(f"/api/fiscal/documents/{res_nfce.data['id']}/xml/")
        self.assertEqual(xml_resp.status_code, 200)
        self.assertIn(b"<?xml", xml_resp.content)

        # Isolamento multi-tenant
        self.api.force_authenticate(self.other_admin)
        self.assertEqual(self.api.get(f"/api/fiscal/documents/{res_nfce.data['id']}/pdf/").status_code, 404)

        # Mecânico sem acesso
        self.api.force_authenticate(self.mechanic)
        self.assertEqual(self.api.get("/api/fiscal/documents/").status_code, 403)
        self.assertEqual(
            self.api.post(
                "/api/fiscal/documents/emit/",
                {"document_type": "NFCE", "sale_id": str(sale2.id)},
                format="json",
            ).status_code,
            403,
        )

    def test_emit_mixed_os_nfse_and_nfe_and_cancel_permissions(self):
        self._enable_full_mock_config()
        order = self._create_mixed_os()

        # Emite NFS-e para os serviços da OS (desconto proporcional: 100 - 10 = 90)
        res_nfse = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFSE", "service_order_id": str(order.id)},
            format="json",
        )
        self.assertEqual(res_nfse.status_code, 201, res_nfse.data)
        self.assertEqual(res_nfse.data["total_amount"], "90.00")
        self.assertIsNotNone(res_nfse.data["verification_code"])

        # Emite NF-e para as peças da mesma OS (desconto proporcional: 100 - 10 = 90)
        res_nfe = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFE", "service_order_id": str(order.id)},
            format="json",
        )
        self.assertEqual(res_nfe.status_code, 201, res_nfe.data)
        self.assertEqual(res_nfe.data["total_amount"], "90.00")

        # Summary bate com os totais emitidos
        summary = self.api.get("/api/fiscal/documents/summary/")
        self.assertEqual(summary.status_code, 200)
        self.assertEqual(summary.data["total_authorized_amount"], "180.00")
        self.assertEqual(summary.data["by_type"]["NFSE"]["count"], 1)
        self.assertEqual(summary.data["by_type"]["NFE"]["count"], 1)

        # Atendente não pode cancelar
        self.api.force_authenticate(self.attendant)
        res_att_cancel = self.api.post(
            f"/api/fiscal/documents/{res_nfe.data['id']}/cancel/",
            {"reason": "Motivo de cancelamento com mais de 15 caracteres"},
            format="json",
        )
        self.assertEqual(res_att_cancel.status_code, 403)

        # Justificativa curta (< 15 chars) rejeitada
        self.api.force_authenticate(self.manager)
        res_short = self.api.post(
            f"/api/fiscal/documents/{res_nfe.data['id']}/cancel/",
            {"reason": "muito curto"},
            format="json",
        )
        self.assertEqual(res_short.status_code, 400)

        # Gerente consegue cancelar e reemitir
        res_cancel = self.api.post(
            f"/api/fiscal/documents/{res_nfe.data['id']}/cancel/",
            {"reason": "Cancelamento por divergencia de dados fiscais"},
            format="json",
        )
        self.assertEqual(res_cancel.status_code, 200, res_cancel.data)
        self.assertEqual(res_cancel.data["status"], FiscalDocumentStatus.CANCELLED)

        # Após cancelar, permite emitir nova NFC-e para a mesma OS
        res_reemit = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFCE", "service_order_id": str(order.id)},
            format="json",
        )
        self.assertEqual(res_reemit.status_code, 201, res_reemit.data)

    @override_settings(FISCAL_WEBHOOK_TOKEN="meu-segredo-webhook")
    def test_fiscal_webhook_auth_and_idempotency(self):
        self._enable_full_mock_config()
        sale = self._create_sale()
        doc_res = self.api.post(
            "/api/fiscal/documents/emit/",
            {"document_type": "NFCE", "sale_id": str(sale.id)},
            format="json",
        )
        provider_ref = doc_res.data["provider_reference"]

        anon = APIClient()
        bad = anon.post(
            "/api/webhooks/fiscal/",
            {"event_id": "evt-1", "event_type": "AUTHORIZED", "provider_reference": provider_ref},
            format="json",
        )
        self.assertEqual(bad.status_code, 403)

        ok1 = anon.post(
            "/api/webhooks/fiscal/",
            {
                "event_id": "evt-1",
                "event_type": "AUTHORIZED",
                "provider": "MOCK",
                "provider_reference": provider_ref,
                "status": "AUTHORIZED",
            },
            format="json",
            HTTP_X_FISCAL_WEBHOOK_TOKEN="meu-segredo-webhook",
        )
        self.assertEqual(ok1.status_code, 200)
        self.assertEqual(ok1.data["status"], "processed")

        ok2 = anon.post(
            "/api/webhooks/fiscal/",
            {"event_id": "evt-1", "event_type": "AUTHORIZED", "provider_reference": provider_ref},
            format="json",
            HTTP_X_FISCAL_WEBHOOK_TOKEN="meu-segredo-webhook",
        )
        self.assertEqual(ok2.status_code, 200)
        self.assertEqual(ok2.data["status"], "already_processed")
        self.assertEqual(FiscalWebhookEvent.objects.count(), 1)

    def test_stock_movement_stores_purchase_invoice_number(self):
        res = self.api.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "IN",
                "quantity": 5,
                "reason": "Compra de peças",
                "invoice_number": "000123",
                "invoice_access_key": "51260311222333000181550010000001231000001234",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["invoice_number"], "000123")
        self.assertEqual(res.data["invoice_access_key"], "51260311222333000181550010000001231000001234")
