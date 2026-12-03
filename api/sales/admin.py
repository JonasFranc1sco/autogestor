from django.contrib import admin
from .models import Sale, SaleProduct


class SaleProductInline(admin.TabularInline):
    model = SaleProduct
    extra = 0


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ("number", "workshop", "client", "seller", "status", "total_price", "created_at")
    list_filter = ("status", "workshop")
    search_fields = ("number", "client__name", "seller__full_name")
    inlines = [SaleProductInline]
