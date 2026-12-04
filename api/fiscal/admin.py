from django.contrib import admin
from .models import FiscalDocument, FiscalWebhookEvent, WorkshopFiscalConfig


@admin.register(WorkshopFiscalConfig)
class WorkshopFiscalConfigAdmin(admin.ModelAdmin):
    list_display = ("workshop", "provider", "environment", "is_enabled", "certificate_expires_at")
    list_filter = ("provider", "environment", "is_enabled")


@admin.register(FiscalDocument)
class FiscalDocumentAdmin(admin.ModelAdmin):
    list_display = ("document_type", "number", "series", "workshop", "status", "total_amount", "created_at")
    list_filter = ("document_type", "status", "provider", "environment")
    search_fields = ("number", "access_key", "protocol")


@admin.register(FiscalWebhookEvent)
class FiscalWebhookEventAdmin(admin.ModelAdmin):
    list_display = ("event_id", "provider", "event_type", "processed_at")
    list_filter = ("provider", "event_type")
