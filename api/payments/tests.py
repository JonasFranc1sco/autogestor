from decimal import Decimal

from rest_framework import status
from rest_framework.test import APITestCase

from clients.models import Client
from core.models import Workshop
from payments.models import Payment, PaymentMachine, PaymentMachineFee, PixAccount
from products.models import Product
from service_order.models import ServiceOrder
from users.models import Role, User
from vehicles.models import Vehicle

MACHINES_URL = "/api/payment-machines/"
PIX_URL = "/api/pix-accounts/"
OS_URL = "/api/service-orders/"


class PaymentsBaseTestCase(APITestCase):
    def setUp(self):
        self.workshop = Workshop.objects.create(name="Oficina A")
        self.other_workshop = Workshop.objects.create(name="Oficina B")

        self.admin = User.objects.create_user(
            email="admin@oficina.com",
            password="senhaForte123",
            full_name="Admin",
            role=Role.ADMIN,
            workshop=self.workshop,
        )
        self.attendant = User.objects.create_user(
            email="atendente@oficina.com",
            password="senhaForte123",
            full_name="Atendente",
            role=Role.ATTENDANT,
            workshop=self.workshop,
        )
        self.other_admin = User.objects.create_user(
            email="admin@outra.com",
            password="senhaForte123",
            full_name="Admin B",
            role=Role.ADMIN,
            workshop=self.other_workshop,
        )

        self.client_obj = Client.objects.create(
            workshop=self.workshop,
            name="João Silva",
            document="12345678901",
        )
        self.vehicle = Vehicle.objects.create(
            workshop=self.workshop,
            owner=self.client_obj,
            brand="Volkswagen",
            model="Gol",
            license_plate="BRA2E19",
        )
        self.product = Product.objects.create(
            workshop=self.workshop,
            name="Filtro de Óleo",
            cost_price=Decimal("20.00"),
            sale_price=Decimal("50.00"),
            stock_quantity=20,
        )
        self.client.force_authenticate(self.admin)

    def create_order(self, service_price="200.00"):
        response = self.client.post(
            OS_URL,
            {
                "client_id": str(self.client_obj.id),
                "vehicle_id": str(self.vehicle.id),
                "services": [{"service_name": "Revisão", "price": service_price}],
                "products": [],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return ServiceOrder.objects.get(id=response.data["id"])


class PixAccountTests(PaymentsBaseTestCase):
    def test_crud_and_default_switch(self):
        res1 = self.client.post(
            PIX_URL,
            {
                "name": "Inter PJ",
                "bank_name": "Banco Inter",
                "key_type": "CNPJ",
                "pix_key": "12345678000199",
                "holder_name": "Oficina A LTDA",
                "is_default": True,
            },
            format="json",
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED, res1.data)
        acc1_id = res1.data["id"]

        res2 = self.client.post(
            PIX_URL,
            {
                "name": "Sicredi Principal",
                "bank_name": "Sicredi",
                "key_type": "EMAIL",
                "pix_key": "pix@oficina.com",
                "is_default": True,
            },
            format="json",
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED, res2.data)

        # Apenas a última marcada como padrão permanece default
        self.assertFalse(PixAccount.objects.get(id=acc1_id).is_default)
        self.assertTrue(PixAccount.objects.get(id=res2.data["id"]).is_default)

        # Nome duplicado na mesma oficina rejeitado
        dup = self.client.post(
            PIX_URL,
            {
                "name": "Inter PJ",
                "key_type": "RANDOM",
                "pix_key": "abc-123",
            },
            format="json",
        )
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

        # Soft delete permite recriar com o mesmo nome
        del_res = self.client.delete(f"{PIX_URL}{acc1_id}/")
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(PixAccount.objects.get(id=acc1_id).is_active)

        recreate = self.client.post(
            PIX_URL,
            {
                "name": "Inter PJ",
                "key_type": "CNPJ",
                "pix_key": "12345678000199",
            },
            format="json",
        )
        self.assertEqual(recreate.status_code, status.HTTP_201_CREATED, recreate.data)

    def test_permissions_and_tenant_isolation(self):
        acc = PixAccount.objects.create(
            workshop=self.workshop,
            name="Conta A",
            key_type=PixAccount.KeyType.EMAIL,
            pix_key="a@oficina.com",
        )

        # Atendente pode ler, mas não pode criar/editar/excluir
        self.client.force_authenticate(self.attendant)
        self.assertEqual(self.client.get(PIX_URL).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.post(
                PIX_URL,
                {"name": "Nova", "key_type": "CPF", "pix_key": "123"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Outra oficina não enxerga a conta
        self.client.force_authenticate(self.other_admin)
        self.assertEqual(self.client.get(PIX_URL).data["count"], 0)
        self.assertEqual(
            self.client.get(f"{PIX_URL}{acc.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )


class PaymentMachineTests(PaymentsBaseTestCase):
    def test_create_machine_with_fees_and_update(self):
        payload = {
            "name": "Stone Balcão",
            "acquirer": "Stone",
            "is_default": True,
            "fees": [
                {"method": "DEBIT", "installments": 1, "fee_percentage": "1.39"},
                {"method": "PIX", "installments": 1, "fee_percentage": "0.75"},
                {"method": "CREDIT", "installments": 1, "fee_percentage": "3.19"},
                {"method": "CREDIT", "installments": 2, "fee_percentage": "4.59"},
                {"method": "CREDIT", "installments": 3, "fee_percentage": "5.49"},
            ],
        }
        res = self.client.post(MACHINES_URL, payload, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(len(res.data["fees"]), 5)

        machine_id = res.data["id"]

        # Atualiza substituindo taxas
        patch_res = self.client.patch(
            f"{MACHINES_URL}{machine_id}/",
            {
                "fees": [
                    {"method": "DEBIT", "installments": 1, "fee_percentage": "1.50"},
                    {"method": "CREDIT", "installments": 1, "fee_percentage": "3.00"},
                ]
            },
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK, patch_res.data)
        self.assertEqual(len(patch_res.data["fees"]), 2)

    def test_rejects_debit_with_multiple_installments_or_duplicate_fee(self):
        res = self.client.post(
            MACHINES_URL,
            {
                "name": "PagBank",
                "fees": [
                    {"method": "DEBIT", "installments": 2, "fee_percentage": "2.00"},
                ],
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        dup = self.client.post(
            MACHINES_URL,
            {
                "name": "PagBank",
                "fees": [
                    {"method": "CREDIT", "installments": 2, "fee_percentage": "4.00"},
                    {"method": "CREDIT", "installments": 2, "fee_percentage": "5.00"},
                ],
            },
            format="json",
        )
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)


class ServiceOrderCheckoutAndFeesTests(PaymentsBaseTestCase):
    def setUp(self):
        super().setUp()
        self.machine = PaymentMachine.objects.create(
            workshop=self.workshop,
            name="Stone Balcão",
            acquirer="Stone",
            is_default=True,
        )
        PaymentMachineFee.objects.create(
            machine=self.machine,
            method="DEBIT",
            installments=1,
            fee_percentage=Decimal("1.50"),
        )
        PaymentMachineFee.objects.create(
            machine=self.machine,
            method="CREDIT",
            installments=3,
            fee_percentage=Decimal("5.00"),
            fee_fixed=Decimal("1.00"),
        )
        PaymentMachineFee.objects.create(
            machine=self.machine,
            method="PIX",
            installments=1,
            fee_percentage=Decimal("1.00"),
        )
        self.pix_account = PixAccount.objects.create(
            workshop=self.workshop,
            name="Inter PJ",
            bank_name="Banco Inter",
            key_type=PixAccount.KeyType.CNPJ,
            pix_key="12345678000199",
            is_default=True,
        )

    def test_credit_payment_applies_machine_fee_and_preserves_snapshot(self):
        order = self.create_order(service_price="300.00")

        res = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "CREDIT",
                "amount": "300.00",
                "machine_id": str(self.machine.id),
                "installments": 3,
                "notes": "NSU 987654",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        # 5% de 300 = 15.00 + 1.00 taxa fixa = 16.00; líquido = 284.00
        self.assertEqual(res.data["fee_percentage"], "5.00")
        self.assertEqual(res.data["fee_fixed"], "1.00")
        self.assertEqual(res.data["fee_amount"], "16.00")
        self.assertEqual(res.data["net_amount"], "284.00")
        self.assertEqual(res.data["installment_value"], "100.00")
        self.assertEqual(res.data["machine"]["name"], "Stone Balcão")

        # Alterar a taxa na maquininha depois NÃO altera o pagamento já registrado
        fee = PaymentMachineFee.objects.get(
            machine=self.machine, method="CREDIT", installments=3
        )
        fee.fee_percentage = Decimal("10.00")
        fee.save()

        payment = Payment.objects.get(id=res.data["id"])
        payment.notes = "NSU atualizado"
        payment.save()
        payment.refresh_from_db()
        self.assertEqual(payment.fee_amount, Decimal("16.00"))
        self.assertEqual(payment.net_amount, Decimal("284.00"))

    def test_split_payment_with_discount_pix_account_and_machine(self):
        order = self.create_order(service_price="530.00")

        # Conclui OS antes de pagar (cenário real de fechamento)
        self.client.post(
            f"{OS_URL}{order.id}/change-status/", {"status": "IN_PROGRESS"}, format="json"
        )
        self.client.post(
            f"{OS_URL}{order.id}/change-status/", {"status": "DONE"}, format="json"
        )

        # Aplica desconto de R$ 30,00 (total cai para 500,00) + 2 pagamentos parciais (200 PIX + 200 Crédito 3x)
        # deixando 100,00 de saldo (pagamento parcial + múltiplas formas)
        res = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "discount": "30.00",
                "payments": [
                    {
                        "method": "PIX",
                        "amount": "200.00",
                        "pix_account_id": str(self.pix_account.id),
                    },
                    {
                        "method": "CREDIT",
                        "amount": "200.00",
                        "machine_id": str(self.machine.id),
                        "installments": 3,
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(len(res.data), 2)

        detail = self.client.get(f"{OS_URL}{order.id}/").data
        self.assertEqual(detail["subtotal_price"], "530.00")
        self.assertEqual(detail["discount"], "30.00")
        self.assertEqual(detail["total_price"], "500.00")
        self.assertEqual(detail["paid_total"], "400.00")
        # Taxa do crédito 3x sobre 200: 5% = 10 + 1 = 11.00
        self.assertEqual(detail["total_fees"], "11.00")
        self.assertEqual(detail["net_paid_total"], "389.00")
        self.assertEqual(detail["balance"], "100.00")

        # Conferir resumo do Caixa (bruto, taxas, líquido, por maquininha e por conta PIX)
        cash = self.client.get("/api/cash-register/").data
        self.assertEqual(cash["total"], "400.00")
        self.assertEqual(cash["total_fees"], "11.00")
        self.assertEqual(cash["net_total"], "389.00")
        self.assertEqual(len(cash["by_machine"]), 1)
        self.assertEqual(cash["by_machine"][0]["machine_name"], "Stone Balcão")
        self.assertEqual(cash["by_machine"][0]["net_total"], "189.00")
        self.assertEqual(len(cash["by_pix_account"]), 1)
        self.assertEqual(cash["by_pix_account"][0]["pix_account_name"], "Inter PJ")
        self.assertEqual(cash["by_pix_account"][0]["total"], "200.00")

        # Conferir Relatórios
        reports = self.client.get("/api/reports/").data
        self.assertEqual(reports["summary"]["received"], "400.00")
        self.assertEqual(reports["summary"]["received_fees"], "11.00")
        self.assertEqual(reports["summary"]["received_net"], "389.00")

    def test_payment_validation_rules(self):
        order = self.create_order(service_price="200.00")

        # PIX não pode ter conta PIX e maquininha simultaneamente
        both = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "PIX",
                "amount": "100.00",
                "pix_account_id": str(self.pix_account.id),
                "machine_id": str(self.machine.id),
            },
            format="json",
        )
        self.assertEqual(both.status_code, status.HTTP_400_BAD_REQUEST)

        # Dinheiro não pode ter maquininha
        cash_machine = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "CASH",
                "amount": "50.00",
                "machine_id": str(self.machine.id),
            },
            format="json",
        )
        self.assertEqual(cash_machine.status_code, status.HTTP_400_BAD_REQUEST)

        # Crédito não pode ter conta PIX
        credit_pix = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "CREDIT",
                "amount": "50.00",
                "pix_account_id": str(self.pix_account.id),
            },
            format="json",
        )
        self.assertEqual(credit_pix.status_code, status.HTTP_400_BAD_REQUEST)

        # Débito não pode parcelar em 2x
        debit_inst = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "DEBIT",
                "amount": "50.00",
                "installments": 2,
            },
            format="json",
        )
        self.assertEqual(debit_inst.status_code, status.HTTP_400_BAD_REQUEST)

        # Maquininha de outra oficina rejeitada
        foreign_machine = PaymentMachine.objects.create(
            workshop=self.other_workshop,
            name="Maquininha Fora",
        )
        cross_tenant = self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {
                "method": "CREDIT",
                "amount": "50.00",
                "machine_id": str(foreign_machine.id),
            },
            format="json",
        )
        self.assertEqual(cross_tenant.status_code, status.HTTP_400_BAD_REQUEST)

    def test_discount_endpoint_and_validations(self):
        order = self.create_order(service_price="200.00")

        # Desconto válido
        res = self.client.post(
            f"{OS_URL}{order.id}/discount/",
            {"discount": "25.00"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["discount"], "25.00")
        self.assertEqual(res.data["total_price"], "175.00")

        # Desconto maior que subtotal rejeitado
        too_big = self.client.post(
            f"{OS_URL}{order.id}/discount/",
            {"discount": "250.00"},
            format="json",
        )
        self.assertEqual(too_big.status_code, status.HTTP_400_BAD_REQUEST)

        # Paga R$ 150,00; depois tenta dar desconto de R$ 100,00 (total 100 < pago 150) -> rejeitado
        self.client.post(
            f"{OS_URL}{order.id}/payments/",
            {"method": "CASH", "amount": "150.00"},
            format="json",
        )
        below_paid = self.client.post(
            f"{OS_URL}{order.id}/discount/",
            {"discount": "100.00"},
            format="json",
        )
        self.assertEqual(below_paid.status_code, status.HTTP_400_BAD_REQUEST)
