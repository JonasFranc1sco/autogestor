from django.contrib import admin
from .models import FinancialEntry


@admin.register(FinancialEntry)
class FinancialEntryAdmin(admin.ModelAdmin):
    list_display = ("description", "workshop", "entry_type", "category", "status", "amount", "due_date")
    list_filter = ("entry_type", "category", "status", "workshop")
    search_fields = ("description", "counterparty")
