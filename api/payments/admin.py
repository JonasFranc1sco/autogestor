from django.contrib import admin
from .models import Payment, PaymentMachine, PaymentMachineFee, PixAccount


class PaymentMachineFeeInline(admin.TabularInline):
    model = PaymentMachineFee
    extra = 0


@admin.register(PaymentMachine)
class PaymentMachineAdmin(admin.ModelAdmin):
    list_display = ("name", "acquirer", "workshop", "is_default", "is_active")
    list_filter = ("workshop", "is_active", "is_default")
    search_fields = ("name", "acquirer")
    inlines = [PaymentMachineFeeInline]


@admin.register(PixAccount)
class PixAccountAdmin(admin.ModelAdmin):
    list_display = ("name", "bank_name", "key_type", "pix_key", "workshop", "is_default", "is_active")
    list_filter = ("workshop", "key_type", "is_active", "is_default")
    search_fields = ("name", "bank_name", "pix_key", "holder_name")


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = (
        "service_order", "method", "installments", "amount",
        "fee_amount", "net_amount", "machine", "pix_account", "paid_at",
    )
    list_filter = ("workshop", "method", "machine", "pix_account")
    search_fields = ("service_order__number", "notes")
