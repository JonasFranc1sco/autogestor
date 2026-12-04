from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient

from clients.models import Client
from core.models import Workshop
from payments.models import Payment, PaymentMachine, PaymentMachineFee, PaymentMethod, PixAccount
from products.models import Product, StockMovement
from sales.models import Sale
from users.models import Role, User


class SaleTests(TestCase):
    def setUp(self):
        self.workshop = Workshop.objects.create(name="Oficina Principal")
        self.other_workshop = Workshop.objects.create(name="Outra Oficina")

        self.admin = User.objects.create_user(
            email="admin@oficina.com",
            full_name="Admin Oficina",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.workshop,
        )
        self.attendant = User.objects.create_user(
            email="atendente@oficina.com",
            full_name="Atendente Vendedor",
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
            full_name="Admin Outra",
            password="Password123!",
            role=Role.ADMIN,
            workshop=self.other_workshop,
        )

        self.client_obj = Client.objects.create(
            workshop=self.workshop,
            name="João Silva",
        )
        self.other_client = Client.objects.create(
            workshop=self.other_workshop,
            name="Maria Outra",
        )

        self.product1 = Product.objects.create(
            workshop=self.workshop,
            name="Filtro de Óleo",
            cost_price=Decimal("20.00"),
            sale_price=Decimal("50.00"),
            stock_quantity=10,
        )
        self.product2 = Product.objects.create(
            workshop=self.workshop,
            name="Óleo 5W30",
            cost_price=Decimal("30.00"),
            sale_price=Decimal("80.00"),
            stock_quantity=5,
        )
        self.other_product = Product.objects.create(
            workshop=self.other_workshop,
            name="Peça Outra Oficina",
            cost_price=Decimal("10.00"),
            sale_price=Decimal("25.00"),
            stock_quantity=10,
        )

        self.machine = PaymentMachine.objects.create(
            workshop=self.workshop,
            name="Stone Balcão",
            acquirer="Stone",
            is_default=True,
        )
        PaymentMachineFee.objects.create(
            machine=self.machine,
            method=PaymentMachineFee.FeeMethod.CREDIT,
            installments=2,
            fee_percentage=Decimal("5.00"),
            fee_fixed=Decimal("0.00"),
        )
        self.pix_account = PixAccount.objects.create(
            workshop=self.workshop,
            name="Inter PJ",
            key_type=PixAccount.KeyType.CNPJ,
            pix_key="12345678000199",
            is_default=True,
        )

        self.api = APIClient()
        self.api.force_authenticate(user=self.admin)

    def _create_sale(self, **overrides):
        payload = {
            "client_id": str(self.client_obj.id),
            "seller_id": str(self.attendant.id),
            "products": [
                {"product_id": str(self.product1.id), "quantity": 2, "price": "50.00", "discount": "10.00"},
                {"product_id": str(self.product2.id), "quantity": 1, "price": "80.00", "discount": "0.00"},
            ],
        }
        payload.update(overrides)
        return self.api.post("/api/sales/", payload, format="json")

    def test_create_sale_decrements_stock_and_calculates_total(self):
        response = self._create_sale()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["number"], 1)
        self.assertEqual(response.data["status"], "OPEN")
        # (2 * 50 - 10) + (1 * 80) = 170.00
        self.assertEqual(response.data["subtotal_price"], "170.00")
        self.assertEqual(response.data["total_price"], "170.00")
        self.assertEqual(response.data["balance"], "170.00")
        self.assertEqual(response.data["seller"]["id"], str(self.attendant.id))

        self.product1.refresh_from_db()
        self.product2.refresh_from_db()
        self.assertEqual(self.product1.stock_quantity, 8)
        self.assertEqual(self.product2.stock_quantity, 4)
        self.assertEqual(StockMovement.objects.filter(sale_id=response.data["id"]).count(), 2)

    def test_create_sale_requires_at_least_one_product(self):
        response = self._create_sale(products=[])
        self.assertEqual(response.status_code, 400)
        self.assertIn("products", response.data)

    def test_create_sale_rejects_duplicate_products(self):
        response = self._create_sale(
            products=[
                {"product_id": str(self.product1.id), "quantity": 1, "price": "50.00"},
                {"product_id": str(self.product1.id), "quantity": 2, "price": "50.00"},
            ]
        )
        self.assertEqual(response.status_code, 400)

    def test_cancel_sale_releases_stock_idempotently(self):
        created = self._create_sale()
        sale_id = created.data["id"]

        res = self.api.post(f"/api/sales/{sale_id}/change-status/", {"status": "CANCELLED"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], "CANCELLED")

        self.product1.refresh_from_db()
        self.product2.refresh_from_db()
        self.assertEqual(self.product1.stock_quantity, 10)
        self.assertEqual(self.product2.stock_quantity, 5)

        sale = Sale.objects.get(pk=sale_id)
        self.assertTrue(sale.stock_released)

    def test_sale_payments_batch_with_machine_fee_pix_and_discount(self):
        created = self._create_sale()
        sale_id = created.data["id"]  # subtotal = 170.00

        res = self.api.post(
            f"/api/sales/{sale_id}/payments/",
            {
                "discount": "20.00",  # final total = 150.00
                "payments": [
                    {
                        "method": PaymentMethod.CREDIT,
                        "amount": "100.00",
                        "machine_id": str(self.machine.id),
                        "installments": 2,
                    },
                    {
                        "method": PaymentMethod.PIX,
                        "amount": "50.00",
                        "pix_account_id": str(self.pix_account.id),
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(len(res.data), 2)
        self.assertEqual(res.data[0]["fee_amount"], "5.00")
        self.assertEqual(res.data[0]["net_amount"], "95.00")

        detail = self.api.get(f"/api/sales/{sale_id}/")
        self.assertEqual(detail.data["discount"], "20.00")
        self.assertEqual(detail.data["total_price"], "150.00")
        self.assertEqual(detail.data["paid_total"], "150.00")
        self.assertEqual(detail.data["total_fees"], "5.00")
        self.assertEqual(detail.data["net_paid_total"], "145.00")
        self.assertEqual(detail.data["balance"], "0.00")

        # Cash register reflects sale payments automatically
        cash = self.api.get("/api/cash-register/")
        self.assertEqual(cash.status_code, 200)
        self.assertEqual(cash.data["total"], "150.00")
        self.assertEqual(cash.data["total_fees"], "5.00")
        self.assertEqual(cash.data["net_total"], "145.00")
        self.assertEqual(cash.data["payments_count"], 2)

        # Cannot delete sale with active payments
        del_res = self.api.delete(f"/api/sales/{sale_id}/")
        self.assertEqual(del_res.status_code, 400)

        # Refund payments (admin allowed)
        for p in res.data:
            refund = self.api.delete(f"/api/sales/{sale_id}/payments/{p['id']}/")
            self.assertEqual(refund.status_code, 204)

        self.assertEqual(Payment.objects.filter(sale_id=sale_id).count(), 0)

    def test_permissions_and_tenant_isolation(self):
        # Mechanic cannot access sales
        self.api.force_authenticate(user=self.mechanic)
        self.assertEqual(self.api.get("/api/sales/").status_code, 403)
        self.assertEqual(self._create_sale().status_code, 403)

        # Attendant can create sale and register payment, but cannot refund or delete
        self.api.force_authenticate(user=self.attendant)
        created = self._create_sale()
        self.assertEqual(created.status_code, 201)
        sale_id = created.data["id"]

        pay = self.api.post(
            f"/api/sales/{sale_id}/payments/",
            {"method": PaymentMethod.CASH, "amount": "50.00"},
            format="json",
        )
        self.assertEqual(pay.status_code, 201)
        self.assertEqual(
            self.api.delete(f"/api/sales/{sale_id}/payments/{pay.data['id']}/").status_code,
            403,
        )
        self.assertEqual(self.api.delete(f"/api/sales/{sale_id}/").status_code, 403)

        # Other workshop cannot see or use cross-tenant resources
        self.api.force_authenticate(user=self.other_admin)
        self.assertEqual(self.api.get(f"/api/sales/{sale_id}/").status_code, 404)
        cross = self.api.post(
            "/api/sales/",
            {
                "client_id": str(self.client_obj.id),
                "products": [{"product_id": str(self.other_product.id), "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(cross.status_code, 400)

    def test_filter_sales_by_date_range(self):
        from datetime import datetime, timezone as dt_timezone

        r1 = self._create_sale()
        r2 = self._create_sale()
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)

        Sale.objects.filter(id=r1.data["id"]).update(
            created_at=datetime(2026, 3, 5, 15, 0, tzinfo=dt_timezone.utc)
        )
        Sale.objects.filter(id=r2.data["id"]).update(
            created_at=datetime(2026, 3, 22, 15, 0, tzinfo=dt_timezone.utc)
        )

        res = self.api.get(
            "/api/sales/",
            {"date_from": "2026-03-20", "date_to": "2026-03-25", "tz": "America/Cuiaba"},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["id"], r2.data["id"])
