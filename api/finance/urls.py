from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    BudgetsReportView,
    CashFlowReportView,
    CashSummaryReportView,
    ClientsVehiclesReportView,
    DreReportView,
    FinancialEntryViewSet,
    ProductsReportView,
    ServiceOrdersReportView,
    ServicesReportView,
)

router = DefaultRouter()
router.register("finance/entries", FinancialEntryViewSet, basename="financial-entry")

urlpatterns = [
    path("finance/reports/service-orders/", ServiceOrdersReportView.as_view(), name="finance-report-os"),
    path("finance/reports/clients-vehicles/", ClientsVehiclesReportView.as_view(), name="finance-report-clients-vehicles"),
    path("finance/reports/budgets/", BudgetsReportView.as_view(), name="finance-report-budgets"),
    path("finance/reports/services/", ServicesReportView.as_view(), name="finance-report-services"),
    path("finance/reports/products/", ProductsReportView.as_view(), name="finance-report-products"),
    path("finance/reports/cash-summary/", CashSummaryReportView.as_view(), name="finance-report-cash-summary"),
    path("finance/reports/cash-flow/", CashFlowReportView.as_view(), name="finance-report-cash-flow"),
    path("finance/reports/dre/", DreReportView.as_view(), name="finance-report-dre"),
] + router.urls
