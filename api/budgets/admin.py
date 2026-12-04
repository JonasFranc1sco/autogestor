from django.contrib import admin
from .models import Budget


@admin.register(Budget)
class BudgetAdmin(admin.ModelAdmin):
    list_display = ("number", "workshop", "display_client_name", "status", "total_price", "created_at")
    list_filter = ("status", "workshop")
    search_fields = ("number", "client__name", "client_name", "rejection_reason")
