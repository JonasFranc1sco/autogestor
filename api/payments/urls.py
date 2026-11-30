from rest_framework.routers import DefaultRouter

from .views import PaymentMachineViewSet, PixAccountViewSet

router = DefaultRouter()
router.register("payment-machines", PaymentMachineViewSet, basename="payment-machine")
router.register("pix-accounts", PixAccountViewSet, basename="pix-account")

urlpatterns = router.urls
