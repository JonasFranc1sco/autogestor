from datetime import timedelta
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from budgets.models import Budget
from clients.models import Client
from core.models import Workshop
from employees.models import Employee
from finance.models import FinancialEntry
from payments.models import Payment, PaymentMachine, PaymentMachineFee, PaymentMethod, PixAccount
from products.models import Product
from sales.models import Sale, SaleProduct
from service_order.models import ServiceOrder, ServiceOrderProduct, ServiceOrderService
from services.models import Service
from users.models import Role, User
from vehicles.models import Vehicle


class FinanceAndBudgetsTests(TestCase):
    def setUp(self):
        self.workshop = Workshop.objects.create(name="Oficina Alpha")
        self.other_workshop = Workshop.objects.create(name="Oficina Beta")

        self.admin = User.objects.create_user(
            email="admin@alpha.com",
            full_name="Admin Alpha",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.workshop,
        )
        self.attendant = User.objects.create_user(
            email="att@alpha.com",
            full_name="Atendente Alpha",
            password="Password123!",
            role=Role.ATTENDANT,
            workshop=self.workshop,
        )
        self.mechanic_user = User.objects.create_user(
            email="mec@alpha.com",
            full_name="Mecânico Alpha",
            password="Password123!",
            role=Role.MECHANIC,
            workshop=self.workshop,
        )
        self.other_admin = User.objects.create_user(
            email="admin@beta.com",
            full_name="Admin Beta",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.other_workshop,
        )

        self.client_obj = Client.objects.create(workshop=self.workshop, name="Carlos Cliente")
        self.vehicle = Vehicle.objects.create(
            workshop=self.workshop,
            owner=self.client_obj,
            brand="Fiat",
            model="Uno",
            license_plate="ABC1D23",
        )
        self.mechanic = Employee.objects.create(
            workshop=self.workshop,
            name="Zé Mecânico",
            commission_percentage=Decimal("10.00"),
            base_salary=Decimal("3000.00"),
        )
        self.service_int = Service.objects.create(
            workshop=self.workshop,
            name="Troca de Óleo",
            category="Revisão",
            sale_price=Decimal("200.00"),
            cost_price=Decimal("50.00"),
        )
        self.service_out = Service.objects.create(
            workshop=self.workshop,
            name="Retífica de Cabeçote",
            category="Motor",
            is_outsourced=True,
            outsourced_cost=Decimal("300.00"),
            sale_price=Decimal("500.00"),
            cost_price=Decimal("300.00"),
        )
        self.product = Product.objects.create(
            workshop=self.workshop,
            name="Filtro de Óleo",
            supplier="AutoPeças Sul",
            cost_price=Decimal("20.00"),
            sale_price=Decimal("50.00"),
            stock_quantity=10,
            min_stock_quantity=3,
        )
        self.machine = PaymentMachine.objects.create(
            workshop=self.workshop,
            name="Stone Balcão",
            is_default=True,
        )
        PaymentMachineFee.objects.create(
            machine=self.machine,
            method=PaymentMachineFee.FeeMethod.CREDIT,
            installments=1,
            fee_percentage=Decimal("5.00"),
            fee_fixed=Decimal("0.00"),
        )
        self.pix = PixAccount.objects.create(
            workshop=self.workshop,
            name="Inter PJ",
            key_type=PixAccount.KeyType.CNPJ,
            pix_key="12345678000199",
            is_default=True,
        )

        # OS concluída (levou 4 horas para fechar) com serviço interno + terceirizado + produto
        self.os_done = ServiceOrder.objects.create(
            workshop=self.workshop,
            client=self.client_obj,
            vehicle=self.vehicle,
            status=ServiceOrder.Status.DONE,
            discount=Decimal("50.00"),
            total_price=Decimal("750.00"),
        )
        now = timezone.now()
        ServiceOrder.objects.filter(pk=self.os_done.pk).update(
            opened_at=now - timedelta(hours=4),
            closed_at=now,
        )
        ServiceOrderService.objects.create(
            service_order=self.os_done,
            service=self.service_int,
            mechanic=self.mechanic,
            price=Decimal("200.00"),
            discount=Decimal("0.00"),
        )
        ServiceOrderService.objects.create(
            service_order=self.os_done,
            service=self.service_out,
            mechanic=self.mechanic,
            price=Decimal("500.00"),
            discount=Decimal("0.00"),
        )
        ServiceOrderProduct.objects.create(
            service_order=self.os_done,
            product=self.product,
            quantity=2,
            price=Decimal("50.00"),
            discount=Decimal("0.00"),
        )

        # Segunda OS aberta para o mesmo veículo (torna o veículo um retorno)
        self.os_open = ServiceOrder.objects.create(
            workshop=self.workshop,
            client=self.client_obj,
            vehicle=self.vehicle,
            status=ServiceOrder.Status.OPEN,
            total_price=Decimal("0.00"),
        )

        # Venda direta de produto
        self.sale = Sale.objects.create(
            workshop=self.workshop,
            client=self.client_obj,
            seller=self.attendant,
            status=Sale.Status.DONE,
            total_price=Decimal("100.00"),
        )
        SaleProduct.objects.create(
            sale=self.sale,
            product=self.product,
            quantity=2,
            price=Decimal("50.00"),
            discount=Decimal("0.00"),
        )

        # Pagamentos: OS na maquininha crédito (5% taxa) + Venda no PIX
        Payment.objects.create(
            workshop=self.workshop,
            service_order=self.os_done,
            method=PaymentMethod.CREDIT,
            machine=self.machine,
            installments=1,
            amount=Decimal("400.00"),
        )
        Payment.objects.create(
            workshop=self.workshop,
            sale=self.sale,
            method=PaymentMethod.PIX,
            pix_account=self.pix,
            amount=Decimal("100.00"),
        )

        self.api = APIClient()
        self.api.force_authenticate(user=self.admin)

    def test_service_orders_report(self):
        res = self.api.get("/api/finance/reports/service-orders/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["counts"]["total"], 2)
        self.assertEqual(res.data["counts"]["open"], 1)
        self.assertEqual(res.data["counts"]["done"], 1)
        self.assertAlmostEqual(res.data["avg_closing_hours"], 4.0, delta=0.1)

    def test_clients_vehicles_report(self):
        res = self.api.get("/api/finance/reports/clients-vehicles/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["clients"]["total_registered"], 1)
        self.assertEqual(res.data["vehicles"]["returning_count"], 1)
        self.assertEqual(res.data["vehicles"]["items"][0]["client_name"], "Carlos Cliente")
        self.assertTrue(res.data["vehicles"]["items"][0]["is_returning"])

    def test_budgets_crud_and_report(self):
        created = self.api.post(
            "/api/budgets/",
            {
                "client_id": str(self.client_obj.id),
                "vehicle_id": str(self.vehicle.id),
                "total_price": "350.00",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        b1 = created.data["id"]

        b2_res = self.api.post(
            "/api/budgets/",
            {"client_name": "Avulso", "total_price": "500.00"},
            format="json",
        )
        b2 = b2_res.data["id"]

        self.assertEqual(self.api.post(f"/api/budgets/{b1}/approve/").status_code, 200)
        # Rejeitar sem motivo deve falhar
        self.assertEqual(self.api.post(f"/api/budgets/{b2}/reject/", {}, format="json").status_code, 400)
        self.assertEqual(
            self.api.post(
                f"/api/budgets/{b2}/reject/",
                {"rejection_reason": "Preço alto"},
                format="json",
            ).status_code,
            200,
        )

        rep = self.api.get("/api/finance/reports/budgets/")
        self.assertEqual(rep.status_code, 200)
        self.assertEqual(rep.data["summary"]["approved"], 1)
        self.assertEqual(rep.data["summary"]["rejected"], 1)
        self.assertEqual(rep.data["summary"]["conversion_rate"], "50.00")
        self.assertEqual(rep.data["rejection_reasons"][0]["reason"], "Preço alto")

    def test_services_and_products_reports(self):
        s_res = self.api.get("/api/finance/reports/services/")
        self.assertEqual(s_res.status_code, 200)
        self.assertEqual(len(s_res.data["by_category"]), 2)
        self.assertEqual(s_res.data["commissions_by_mechanic"][0]["commission_total"], "70.00")
        self.assertEqual(s_res.data["outsourced"]["count"], 1)
        self.assertEqual(s_res.data["outsourced"]["cost"], "300.00")

        p_res = self.api.get("/api/finance/reports/products/")
        self.assertEqual(p_res.status_code, 200)
        # 2 na OS + 2 na Venda = 4 unidades * R$ 50 = R$ 200 (custo 80, lucro 120)
        self.assertEqual(p_res.data["top_sold"][0]["quantity"], 4)
        self.assertEqual(p_res.data["top_sold"][0]["profit"], "120.00")
        self.assertEqual(p_res.data["by_supplier"][0]["supplier"], "AutoPeças Sul")

    def test_cash_summary_cash_flow_entries_and_dre(self):
        # Criar conta a pagar (folha de pagamento) e baixar
        entry_res = self.api.post(
            "/api/finance/entries/",
            {
                "entry_type": FinancialEntry.EntryType.PAYABLE,
                "category": FinancialEntry.Category.PAYROLL,
                "description": "Folha Mensal",
                "amount": "200.00",
                "due_date": timezone.localdate().isoformat(),
            },
            format="json",
        )
        self.assertEqual(entry_res.status_code, 201)
        entry_id = entry_res.data["id"]
        self.assertEqual(self.api.post(f"/api/finance/entries/{entry_id}/mark-paid/").status_code, 200)

        # Criar despesa fixa SEM data de vencimento (pendente) — deve ser aceita e aparecer na DRE!
        fixed_res = self.api.post(
            "/api/finance/entries/",
            {
                "entry_type": FinancialEntry.EntryType.PAYABLE,
                "category": FinancialEntry.Category.FIXED_EXPENSE,
                "description": "Aluguel da Oficina",
                "amount": "150.00",
            },
            format="json",
        )
        self.assertEqual(fixed_res.status_code, 201, fixed_res.data)
        self.assertTrue(fixed_res.data["is_recurring"])
        self.assertIsNone(fixed_res.data["due_date"])
        self.assertFalse(fixed_res.data["is_overdue"])

        # Lançamento não-fixo sem due_date deve retornar 400
        bad_entry = self.api.post(
            "/api/finance/entries/",
            {
                "entry_type": FinancialEntry.EntryType.PAYABLE,
                "category": FinancialEntry.Category.PARTS,
                "description": "Sem vencimento",
                "amount": "50.00",
            },
            format="json",
        )
        self.assertEqual(bad_entry.status_code, 400)

        # Data invertida nos relatórios deve retornar 400
        self.assertEqual(
            self.api.get("/api/finance/reports/dre/?date_from=2026-12-20&date_to=2026-12-01").status_code,
            400,
        )

        # Fuso horário diferente de Brasília (ex.: America/Cuiaba UTC-4 às 23:30 local = 03:30 UTC do dia seguinte)
        from datetime import datetime, timezone as dt_timezone
        late_sale = Sale.objects.create(
            workshop=self.workshop,
            client=self.client_obj,
            seller=self.attendant,
            status=Sale.Status.DONE,
            total_price=Decimal("50.00"),
        )
        SaleProduct.objects.create(
            sale=late_sale,
            product=self.product,
            quantity=1,
            price=Decimal("50.00"),
        )
        Sale.objects.filter(pk=late_sale.pk).update(
            created_at=datetime(2026, 5, 11, 3, 30, 0, tzinfo=dt_timezone.utc)
        )
        dre_utc4 = self.api.get(
            "/api/finance/reports/dre/?date_from=2026-05-10&date_to=2026-05-10&tz=America/Cuiaba"
        )
        self.assertEqual(dre_utc4.status_code, 200)
        self.assertEqual(dre_utc4.data["revenue"]["gross_products"], "50.00")

        # Cash summary
        cash_res = self.api.get("/api/finance/reports/cash-summary/")
        self.assertEqual(cash_res.status_code, 200)
        self.assertEqual(cash_res.data["summary"]["gross_revenue"], "500.00")
        self.assertEqual(cash_res.data["summary"]["fees_total"], "20.00")
        self.assertEqual(cash_res.data["summary"]["net_revenue"], "480.00")
        self.assertEqual(cash_res.data["summary"]["discounts_total"], "50.00")
        self.assertEqual(len(cash_res.data["by_machine"]), 1)
        self.assertEqual(len(cash_res.data["by_pix_account"]), 1)

        # Cash flow (Regime de Caixa — apenas o que foi efetivamente pago)
        cf_res = self.api.get("/api/finance/reports/cash-flow/")
        self.assertEqual(cf_res.status_code, 200)
        self.assertEqual(cf_res.data["summary"]["total_inflows"], "480.00")
        self.assertEqual(cf_res.data["summary"]["total_outflows"], "200.00")
        self.assertEqual(cf_res.data["summary"]["net_cash_flow"], "280.00")

        # DRE (Regime de Competência — inclui folha paga E despesa fixa pendente!)
        dre_res = self.api.get("/api/finance/reports/dre/")
        self.assertEqual(dre_res.status_code, 200)
        self.assertEqual(dre_res.data["revenue"]["gross_total"], "900.00")
        self.assertEqual(dre_res.data["revenue"]["discounts_total"], "50.00")
        self.assertEqual(dre_res.data["revenue"]["machine_fees_total"], "20.00")
        self.assertEqual(dre_res.data["revenue"]["net_revenue"], "830.00")
        costs_by_key = {c["key"]: c for c in dre_res.data["operating_costs"]}
        self.assertEqual(costs_by_key["parts"]["amount"], "80.00")
        self.assertEqual(costs_by_key["commissions"]["amount"], "70.00")
        self.assertEqual(costs_by_key["payroll"]["amount"], "200.00")
        self.assertEqual(costs_by_key["outsourced_services"]["amount"], "300.00")
        self.assertEqual(costs_by_key["fixed_expenses"]["amount"], "150.00")
        self.assertEqual(dre_res.data["entries_summary"]["payables_paid"], "200.00")
        self.assertEqual(dre_res.data["entries_summary"]["payables_pending"], "150.00")

        # Permissões: atendente e mecânico não acessam nenhum endpoint do financeiro nem o caixa
        restricted_endpoints = [
            "/api/finance/entries/",
            "/api/finance/reports/dre/",
            "/api/finance/reports/cash-summary/",
            "/api/finance/reports/cash-flow/",
            "/api/finance/reports/service-orders/",
            "/api/finance/reports/clients-vehicles/",
            "/api/finance/reports/budgets/",
            "/api/finance/reports/services/",
            "/api/finance/reports/products/",
            "/api/cash-register/",
        ]
        for restricted_user in (self.attendant, self.mechanic_user):
            self.api.force_authenticate(user=restricted_user)
            for url in restricted_endpoints:
                self.assertEqual(
                    self.api.get(url).status_code,
                    403,
                    f"Esperado 403 para {restricted_user.role} em {url}",
                )

        # Mecânico também não acessa orçamentos nem escrita de lançamentos
        self.api.force_authenticate(user=self.mechanic_user)
        self.assertEqual(self.api.get("/api/budgets/").status_code, 403)
        self.assertEqual(
            self.api.post(
                "/api/finance/entries/",
                {
                    "entry_type": FinancialEntry.EntryType.PAYABLE,
                    "category": FinancialEntry.Category.OTHER,
                    "description": "Teste",
                    "amount": "10.00",
                    "due_date": timezone.localdate().isoformat(),
                },
                format="json",
            ).status_code,
            403,
        )

        # Isolamento multi-tenant
        self.api.force_authenticate(user=self.other_admin)
        self.assertEqual(self.api.get("/api/finance/entries/").data["count"], 0)
        self.assertEqual(self.api.get("/api/finance/reports/service-orders/").data["counts"]["total"], 0)
