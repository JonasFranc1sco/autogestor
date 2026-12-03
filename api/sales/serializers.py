from decimal import Decimal
from django.db import transaction
from rest_framework import serializers

from clients.models import Client
from clients.serializers import ClientSerializer
from core.tenancy import TenantPrimaryKeyRelatedField
from payments.serializers import PaymentSerializer
from products.models import Product, StockMovement
from products.serializers import ProductsSerializer
from products.services.stock import StockService
from users.models import User
from users.serializers.user import UserListSerializer

from .models import Sale, SaleProduct


class SaleProductSerializer(serializers.ModelSerializer):
    product = ProductsSerializer(read_only=True)
    product_id = TenantPrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_active=True),
        write_only=True,
        source="product",
    )
    price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
    )
    discount = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
    )
    total_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = SaleProduct
        fields = [
            "id", "product", "product_id",
            "quantity", "price", "discount", "total_price",
        ]

    def validate(self, attrs):
        quantity = attrs.get("quantity", 1)
        if quantity < 1:
            raise serializers.ValidationError(
                {"quantity": "A quantidade deve ser maior ou igual a 1."}
            )

        product = attrs.get("product")
        price = attrs.get("price")
        if price is None:
            attrs["price"] = product.sale_price if product else Decimal("0.00")

        discount = attrs.get("discount", Decimal("0.00"))
        if discount > attrs["price"] * quantity:
            raise serializers.ValidationError(
                {"discount": "O desconto não pode ser maior que o total do item."}
            )
        return attrs


class SaleSerializer(serializers.ModelSerializer):
    client = ClientSerializer(read_only=True)
    client_id = TenantPrimaryKeyRelatedField(
        queryset=Client.objects.filter(is_active=True),
        write_only=True,
        source="client",
    )
    seller = UserListSerializer(read_only=True)
    seller_id = TenantPrimaryKeyRelatedField(
        queryset=User.objects.filter(is_active=True),
        write_only=True,
        source="seller",
        required=False,
        allow_null=True,
    )
    products = SaleProductSerializer(many=True, required=False)
    payments = PaymentSerializer(many=True, read_only=True)
    discount = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
    )
    subtotal_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    paid_total = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    total_fees = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    net_paid_total = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    balance = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )

    class Meta:
        model = Sale
        fields = [
            "id", "number",
            "client", "client_id",
            "seller", "seller_id",
            "status",
            "subtotal_price", "discount", "total_price",
            "paid_total", "total_fees", "net_paid_total", "balance",
            "products", "payments",
            "created_at", "updated_at", "opened_at", "closed_at",
        ]
        read_only_fields = [
            "number", "status", "subtotal_price", "total_price",
            "paid_total", "total_fees", "net_paid_total", "balance",
            "created_at", "updated_at", "opened_at", "closed_at",
        ]

    def validate(self, attrs):
        if self.instance is not None and self.instance.status in Sale.CLOSED_STATUSES:
            raise serializers.ValidationError(
                "Não é possível alterar uma venda encerrada."
            )

        products_items = attrs.get("products")
        if self.instance is None:
            if not products_items:
                raise serializers.ValidationError(
                    {"products": "Informe ao menos um produto para criar a venda."}
                )
        elif products_items is not None and len(products_items) == 0:
            raise serializers.ValidationError(
                {"products": "A venda deve conter ao menos um produto."}
            )

        product_keys = set()
        for item_data in (products_items or []):
            product = item_data.get("product")
            key = str(product.pk) if product is not None else None
            if key and key in product_keys:
                raise serializers.ValidationError(
                    {"products": "Produto duplicado na mesma venda."}
                )
            if key:
                product_keys.add(key)

        return attrs

    def _get_user(self):
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            return request.user
        return None

    def _get_workshop(self, validated_data):
        workshop = validated_data.pop("workshop", None)
        if workshop is None:
            request = self.context.get("request")
            if request is not None and request.user.is_authenticated:
                workshop = request.user.workshop
        return workshop

    def _create_product_item(self, sale, item_data, user=None):
        product = item_data["product"]
        quantity = item_data.get("quantity", 1)

        SaleProduct.objects.create(
            sale=sale,
            product=product,
            quantity=quantity,
            price=item_data.get("price", product.sale_price),
            discount=item_data.get("discount", Decimal("0.00")),
        )

        StockService.register_movement(
            product=product,
            movement_type=StockMovement.MovementType.OUT,
            quantity=-quantity,
            reason=f"Venda #{sale.number} — baixa de produto",
            sale=sale,
            user=user,
        )

    def _return_products_stock(self, sale, user=None):
        for item in sale.products.all():
            StockService.register_movement(
                product=item.product,
                movement_type=StockMovement.MovementType.IN,
                quantity=item.quantity,
                reason=f"Venda #{sale.number} — devolução de produto",
                sale=sale,
                user=user,
            )

    @transaction.atomic
    def create(self, validated_data):
        products_data = validated_data.pop("products", [])
        workshop = self._get_workshop(validated_data)
        if workshop is None:
            raise serializers.ValidationError(
                "Não foi possível identificar a oficina para criar a venda."
            )

        user = self._get_user()
        if user is not None:
            validated_data.setdefault("created_by", user)
            if "seller" not in validated_data:
                validated_data["seller"] = user

        sale = Sale.objects.create(workshop=workshop, **validated_data)

        for item_data in products_data:
            self._create_product_item(sale, item_data, user=user)

        subtotal = sale.subtotal_price
        if sale.discount > subtotal:
            raise serializers.ValidationError(
                {"discount": f"O desconto ({sale.discount}) não pode exceder o subtotal da venda ({subtotal})."}
            )
        sale.total_price = sale.calculate_total()
        sale.save(update_fields=["total_price"])

        return sale

    @transaction.atomic
    def update(self, instance, validated_data):
        locked_sale = Sale.objects.select_for_update().get(pk=instance.pk)
        if locked_sale.status in Sale.CLOSED_STATUSES:
            raise serializers.ValidationError(
                "Não é possível alterar uma venda encerrada."
            )

        products_data = validated_data.pop("products", None)
        validated_data.pop("workshop", None)

        instance = super().update(instance, validated_data)

        if products_data is not None:
            user = self._get_user()
            self._return_products_stock(instance, user=user)
            instance.products.all().delete()
            for item_data in products_data:
                self._create_product_item(instance, item_data, user=user)

        subtotal = instance.subtotal_price
        if instance.discount > subtotal:
            raise serializers.ValidationError(
                {"discount": f"O desconto ({instance.discount}) não pode exceder o subtotal da venda ({subtotal})."}
            )

        new_total = instance.calculate_total()
        paid_total = locked_sale.paid_total
        if new_total < paid_total:
            raise serializers.ValidationError(
                {
                    "detail": (
                        f"O novo valor total da venda ({new_total}) não pode ser menor "
                        f"que o valor já pago ({paid_total}). Estorne os pagamentos antes de reduzir os itens."
                    )
                }
            )
        instance.total_price = new_total
        instance.save(update_fields=["total_price"])

        return instance
