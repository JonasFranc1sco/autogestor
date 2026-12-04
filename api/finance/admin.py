from django.contrib import admin
from .models import FinancialEntry, FinancialEntryPayment


@admin.register(FinancialEntry)
class FinancialEntryAdmin(admin.ModelAdmin):
    list_display = ("description", "workshop", "entry_type", "category", "is_recurring", "status", "amount", "due_date")
    list_filter = ("entry_type", "category", "is_recurring", "status", "workshop")
    search_fields = ("description", "counterparty")


@admin.register(FinancialEntryPayment)
class FinancialEntryPaymentAdmin(admin.ModelAdmin):
    list_display = ("entry", "reference_month", "amount", "paid_at", "payment_method")
    list_filter = ("reference_month", "payment_method")
    search_fields = ("entry__description", "entry__counterparty")
