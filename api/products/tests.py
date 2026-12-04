from rest_framework import status
from rest_framework.test import APITestCase

from core.models import Workshop
from products.models import Product
from users.models import User, Role

PRODUCTS_URL = "/api/products/"


class ProductApiTests(APITestCase):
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
        self.mechanic = User.objects.create_user(
            email="mecanico@oficina.com",
            password="senhaForte123",
            full_name="Mecânico",
            role=Role.MECHANIC,
            workshop=self.workshop,
        )
        self.client.force_authenticate(self.admin)

    def payload(self, **overrides):
        data = {
            "name": "Filtro de Óleo",
            "reference_code": "FO-001",
            "barcode": "7891234567890",
            "description": "Filtro de óleo padrão",
            "application": "Gol 2010-2020",
            "supplier": "Fornecedor X",
            "brand": "Marca Y",
            "cost_price": "20.00",
            "margin_percentage": "100.00",
            "sale_price": "40.00",
            "stock_quantity": 15,
            "min_stock_quantity": 5,
            "location": "Corredor A",
        }
        data.update(overrides)
        return data

    def test_create_product(self):
        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        product = Product.objects.get(barcode="7891234567890")
        self.assertEqual(product.workshop, self.workshop)

    def test_negative_stock_rejected(self):
        response = self.client.post(
            PRODUCTS_URL,
            self.payload(stock_quantity=-5),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cost_hidden_for_mechanic(self):
        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")
        product_id = response.data["id"]

        self.client.force_authenticate(self.mechanic)
        response = self.client.get(f"{PRODUCTS_URL}{product_id}/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("cost_price", response.data)
        self.assertNotIn("margin_percentage", response.data)
        self.assertIn("sale_price", response.data)

    def test_cost_visible_for_admin(self):
        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")

        self.assertIn("cost_price", response.data)

    def test_duplicate_barcode_in_workshop_rejected(self):
        self.client.post(PRODUCTS_URL, self.payload(), format="json")

        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_same_barcode_allowed_in_other_workshop(self):
        self.client.post(PRODUCTS_URL, self.payload(), format="json")

        Product.objects.create(
            workshop=self.other_workshop,
            name="Filtro de Outra Oficina",
            barcode="7891234567890",
            cost_price=10,
            sale_price=20,
        )
        self.assertEqual(Product.objects.filter(barcode="7891234567890").count(), 2)

    def test_list_scoped_by_workshop(self):
        self.client.post(PRODUCTS_URL, self.payload(), format="json")
        Product.objects.create(
            workshop=self.other_workshop,
            name="Produto Fora",
            cost_price=10,
            sale_price=20,
        )

        response = self.client.get(PRODUCTS_URL)

        names = {item["name"] for item in response.data["results"]}
        self.assertIn("Filtro de Óleo", names)
        self.assertNotIn("Produto Fora", names)

    def test_soft_delete_hides_product(self):
        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")
        product_id = response.data["id"]

        delete = self.client.delete(f"{PRODUCTS_URL}{product_id}/")
        self.assertEqual(delete.status_code, status.HTTP_204_NO_CONTENT)

        response = self.client.get(PRODUCTS_URL)
        self.assertEqual(response.data["count"], 0)

    def test_search_product_by_id_prefix(self):
        res1 = self.client.post(PRODUCTS_URL, self.payload(name="Filtro A", barcode="7890001", reference_code="REF-1"), format="json")
        self.client.post(PRODUCTS_URL, self.payload(name="Filtro B", barcode="7890002", reference_code="REF-2"), format="json")
        short_id = res1.data["id"][:8]

        response = self.client.get(PRODUCTS_URL, {"search": short_id})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], res1.data["id"])

    def test_only_admin_and_manager_can_delete_product(self):
        response = self.client.post(PRODUCTS_URL, self.payload(), format="json")
        product_id = response.data["id"]

        attendant = User.objects.create_user(
            email="atendente.prod@oficina.com",
            password="senhaForte123",
            full_name="Atendente",
            role=Role.ATTENDANT,
            workshop=self.workshop,
        )
        for user in (attendant, self.mechanic):
            self.client.force_authenticate(user)
            del_resp = self.client.delete(f"{PRODUCTS_URL}{product_id}/")
            self.assertEqual(del_resp.status_code, status.HTTP_403_FORBIDDEN)

        manager = User.objects.create_user(
            email="gerente.prod@oficina.com",
            password="senhaForte123",
            full_name="Gerente",
            role=Role.MANAGER,
            workshop=self.workshop,
        )
        self.client.force_authenticate(manager)
        del_resp = self.client.delete(f"{PRODUCTS_URL}{product_id}/")
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)

    def test_low_stock_filter_returns_only_products_at_or_below_minimum(self):
        low = self.client.post(
            PRODUCTS_URL,
            self.payload(name="Produto Baixo", barcode="7891111", reference_code="LOW-1", stock_quantity=3, min_stock_quantity=5),
            format="json",
        )
        self.client.post(
            PRODUCTS_URL,
            self.payload(name="Produto Normal", barcode="7892222", reference_code="OK-1", stock_quantity=20, min_stock_quantity=5),
            format="json",
        )

        response = self.client.get(PRODUCTS_URL, {"low_stock": "true"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], low.data["id"])


class StockMovementApiTests(APITestCase):
    def setUp(self):
        self.workshop = Workshop.objects.create(name="Oficina A")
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
        self.product = Product.objects.create(
            workshop=self.workshop,
            name="Filtro de Óleo",
            cost_price=10,
            sale_price=20,
            stock_quantity=10,
        )
        self.client.force_authenticate(self.admin)

    def test_manual_in_movement_updates_stock(self):
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "IN",
                "quantity": 5,
                "reason": "Compra NF 123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_quantity, 15)
        self.assertEqual(response.data["stock_after"], 15)

    def test_out_movement_decreases_stock(self):
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "OUT",
                "quantity": -3,
                "reason": "Ajuste de inventário",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_quantity, 7)

    def test_out_beyond_stock_rejected(self):
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "OUT",
                "quantity": -50,
                "reason": "Perda",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_quantity, 10)

    def test_adjust_movement_sets_delta(self):
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "ADJUST",
                "quantity": -2,
                "reason": "Contagem de inventário",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_quantity, 8)

    def test_zero_quantity_rejected(self):
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "IN",
                "quantity": 0,
                "reason": "Inválido",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_attendant_cannot_create_movement(self):
        self.client.force_authenticate(self.attendant)
        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "IN",
                "quantity": 5,
                "reason": "Compra",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_list_scoped_by_workshop(self):
        other_workshop = Workshop.objects.create(name="Oficina B")
        other_product = Product.objects.create(
            workshop=other_workshop, name="Produto Fora", cost_price=1, sale_price=2
        )
        from products.services.stock import StockService
        from products.models import StockMovement

        StockService.register_movement(
            product=self.product,
            movement_type=StockMovement.MovementType.IN,
            quantity=5,
            reason="Compra",
            user=self.admin,
        )
        StockService.register_movement(
            product=other_product,
            movement_type=StockMovement.MovementType.IN,
            quantity=5,
            reason="Compra",
        )

        response = self.client.get("/api/stock-movements/")

        reasons = response.data["results"]
        self.assertEqual(len(reasons), 1)
        self.assertEqual(reasons[0]["product_name"], "Filtro de Óleo")

    def test_inactive_product_rejected_in_movement(self):
        self.product.is_active = False
        self.product.save(update_fields=["is_active"])

        response = self.client.post(
            "/api/stock-movements/",
            {
                "product": str(self.product.id),
                "movement_type": "IN",
                "quantity": 5,
                "reason": "Compra para produto inativo",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("product", response.data)