from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    FiscalDocumentViewSet,
    FiscalWebhookView,
    WorkshopCertificateUploadView,
    WorkshopFiscalConfigView,
    WorkshopMockCertificateView,
)

router = DefaultRouter()
router.register(r"fiscal/documents", FiscalDocumentViewSet, basename="fiscal-document")

urlpatterns = [
    path("fiscal/config/", WorkshopFiscalConfigView.as_view(), name="fiscal-config"),
    path("fiscal/config/certificate/", WorkshopCertificateUploadView.as_view(), name="fiscal-certificate"),
    path("fiscal/config/mock-certificate/", WorkshopMockCertificateView.as_view(), name="fiscal-mock-certificate"),
    path("webhooks/fiscal/", FiscalWebhookView.as_view(), name="fiscal-webhook"),
    path("", include(router.urls)),
]
