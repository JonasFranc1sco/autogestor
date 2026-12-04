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

    def test_recurring_monthly_payment_cycle_and_date_filters(self):
        today = timezone.localdate()
        curr_month_str = today.strftime("%Y-%m")
        if today.month == 12:
            next_month_date = today.replace(year=today.year + 1, month=1, day=1)
        else:
            next_month_date = today.replace(month=today.month + 1, day=1)
        next_month_str = next_month_date.strftime("%Y-%m")
        next_month_end = next_month_date.replace(day=28).isoformat()

        # Cria despesa fixa mensal já paga no mês atual
        fixed_res = self.api.post(
            "/api/finance/entries/",
            {
                "entry_type": FinancialEntry.EntryType.PAYABLE,
                "category": FinancialEntry.Category.FIXED_EXPENSE,
                "status": FinancialEntry.Status.PAID,
                "description": "Aluguel Galpão",
                "amount": "2000.00",
                "reference_month": curr_month_str,
                "payment_method": PaymentMethod.TRANSFER,
            },
            format="json",
        )
        self.assertEqual(fixed_res.status_code, 201, fixed_res.data)
        fixed_id = fixed_res.data["id"]
        self.assertEqual(fixed_res.data["status"], FinancialEntry.Status.PAID)
        self.assertEqual(fixed_res.data["reference_month"], curr_month_str)

        # Cria lançamento avulso com vencimento apenas no mês seguinte
        one_off_res = self.api.post(
            "/api/finance/entries/",
            {
                "entry_type": FinancialEntry.EntryType.PAYABLE,
                "category": FinancialEntry.Category.PARTS,
                "description": "Boleto Peças Próximo Mês",
                "amount": "500.00",
                "due_date": next_month_date.replace(day=10).isoformat(),
            },
            format="json",
        )
        self.assertEqual(one_off_res.status_code, 201, one_off_res.data)

        # No mês atual: fixa aparece como PAID e o boleto do próximo mês não aparece no filtro de data
        curr_start = today.replace(day=1).isoformat()
        curr_end = today.isoformat()
        curr_list = self.api.get(f"/api/finance/entries/?date_from={curr_start}&date_to={curr_end}")
        self.assertEqual(curr_list.status_code, 200)
        self.assertEqual(curr_list.data["count"], 1)
        self.assertEqual(curr_list.data["results"][0]["id"], fixed_id)
        self.assertEqual(curr_list.data["results"][0]["status"], FinancialEntry.Status.PAID)
        self.assertEqual(curr_list.data["results"][0]["reference_month"], curr_month_str)

        # Filtro de status no mês atual: PAID encontra, PENDING não encontra
        self.assertEqual(
            self.api.get(
                f"/api/finance/entries/?date_from={curr_start}&date_to={curr_end}&status=PAID"
            ).data["count"],
            1,
        )
        self.assertEqual(
            self.api.get(
                f"/api/finance/entries/?date_from={curr_start}&date_to={curr_end}&status=PENDING"
            ).data["count"],
            0,
        )

        # Summary no mês atual: fixa já está paga
        curr_sum = self.api.get(
            f"/api/finance/entries/summary/?date_from={curr_start}&date_to={curr_end}"
        )
        self.assertEqual(curr_sum.status_code, 200)
        self.assertEqual(curr_sum.data["reference_month"], curr_month_str)
        self.assertEqual(curr_sum.data["fixed_payables"], "2000.00")
        self.assertEqual(curr_sum.data["fixed_payables_paid"], "2000.00")
        self.assertEqual(curr_sum.data["fixed_payables_pending"], "0.00")
        self.assertEqual(curr_sum.data["pending_payables"], "0.00")

        # No mês seguinte: a mesma despesa fixa volta automaticamente a ficar PENDING!
        next_start = next_month_date.isoformat()
        next_list = self.api.get(f"/api/finance/entries/?date_from={next_start}&date_to={next_month_end}")
        self.assertEqual(next_list.status_code, 200)
        self.assertEqual(next_list.data["count"], 2)
        fixed_next = next(item for item in next_list.data["results"] if item["id"] == fixed_id)
        self.assertEqual(fixed_next["status"], FinancialEntry.Status.PENDING)
        self.assertIsNone(fixed_next["paid_at"])
        self.assertEqual(fixed_next["reference_month"], next_month_str)

        # Filtro de status no mês seguinte: PENDING encontra fixa + avulso; PAID retorna 0
        self.assertEqual(
            self.api.get(
                f"/api/finance/entries/?date_from={next_start}&date_to={next_month_end}&status=PENDING"
            ).data["count"],
            2,
        )
        self.assertEqual(
            self.api.get(
                f"/api/finance/entries/?date_from={next_start}&date_to={next_month_end}&status=PAID"
            ).data["count"],
            0,
        )

        # Summary no mês seguinte: fixa pendente + boleto avulso = 2500.00
        next_sum = self.api.get(
            f"/api/finance/entries/summary/?date_from={next_start}&date_to={next_month_end}"
        )
        self.assertEqual(next_sum.status_code, 200)
        self.assertEqual(next_sum.data["reference_month"], next_month_str)
        self.assertEqual(next_sum.data["fixed_payables"], "2000.00")
        self.assertEqual(next_sum.data["fixed_payables_paid"], "0.00")
        self.assertEqual(next_sum.data["fixed_payables_pending"], "2000.00")
        self.assertEqual(next_sum.data["pending_payables"], "2500.00")

        # Dar baixa no mês seguinte e depois estornar não afeta o pagamento do mês atual
        pay_next = self.api.post(
            f"/api/finance/entries/{fixed_id}/mark-paid/",
            {"reference_month": next_month_str, "payment_method": PaymentMethod.PIX},
            format="json",
        )
        self.assertEqual(pay_next.status_code, 200)
        self.assertEqual(pay_next.data["status"], FinancialEntry.Status.PAID)
        self.assertEqual(pay_next.data["reference_month"], next_month_str)

        reopen_next = self.api.post(
            f"/api/finance/entries/{fixed_id}/reopen/",
            {"reference_month": next_month_str},
            format="json",
        )
        self.assertEqual(reopen_next.status_code, 200)
        self.assertEqual(reopen_next.data["status"], FinancialEntry.Status.PENDING)

        # Mês atual continua PAID
        curr_check = self.api.get(f"/api/finance/entries/{fixed_id}/?reference_month={curr_month_str}")
        self.assertEqual(curr_check.status_code, 200)
        self.assertEqual(curr_check.data["status"], FinancialEntry.Status.PAID)

        # Regime de Caixa inclui o pagamento da fixa com a competência explícita na descrição
        cf_res = self.api.get(f"/api/finance/reports/cash-flow/?date_from={curr_start}&date_to={curr_end}")
        self.assertEqual(cf_res.status_code, 200)
        self.assertEqual(cf_res.data["summary"]["total_outflows"], "2000.00")
        expected_ref_label = today.strftime("%m/%Y")
        self.assertTrue(
            any(
                f"Aluguel Galpão (Ref. {expected_ref_label})" == m["description"]
                for m in cf_res.data["movements"]
            ),
            cf_res.data["movements"],
        )

        # DRE do mês atual mostra fixa como paga; DRE do próximo mês mostra fixa como pendente
        dre_curr = self.api.get(f"/api/finance/reports/dre/?date_from={curr_start}&date_to={curr_end}")
        self.assertEqual(dre_curr.status_code, 200)
        self.assertEqual(dre_curr.data["entries_summary"]["payables_paid"], "2000.00")
        self.assertEqual(dre_curr.data["entries_summary"]["payables_pending"], "0.00")

        dre_next = self.api.get(f"/api/finance/reports/dre/?date_from={next_start}&date_to={next_month_end}")
        self.assertEqual(dre_next.status_code, 200)
        self.assertEqual(dre_next.data["entries_summary"]["payables_paid"], "0.00")
        self.assertEqual(dre_next.data["entries_summary"]["payables_pending"], "2500.00")
