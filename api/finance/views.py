import calendar
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db.models import Avg, Count, DurationField, Exists, ExpressionWrapper, F, OuterRef, Prefetch, Q, Sum
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from budgets.models import Budget
from clients.models import Client
from core.tenancy import TenantViewSetMixin, tenant_of
from employees.models import Employee
from payments.models import Payment, PaymentMethod
from products.models import Product
from sales.models import Sale, SaleProduct
from service_order.models import ServiceOrder, ServiceOrderProduct, ServiceOrderService
from users.permissions import IsManagerOrAdmin
from vehicles.models import Vehicle

from .models import FinancialEntry, FinancialEntryPayment
from .serializers import FinancialEntrySerializer, parse_reference_month

ZERO = Decimal("0.00")


def _q2(value) -> Decimal:
    return Decimal(value or 0).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _fmt(value) -> str:
    return f"{_q2(value):.2f}"


def _pct(part: Decimal, whole: Decimal) -> str:
    if not whole or whole <= 0:
        return "0.00"
    return f"{((part / whole) * Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}"


def _resolve_tz(request):
    raw_tz = (request.query_params.get("tz") or "").strip()
    if raw_tz:
        try:
            return ZoneInfo(raw_tz)
        except (ZoneInfoNotFoundError, KeyError, ValueError):
            pass
    return timezone.get_current_timezone()


def _parse_period(request):
    user_tz = _resolve_tz(request)
    today = timezone.now().astimezone(user_tz).date()

    def _parse(param, default):
        raw = request.query_params.get(param)
        if not raw:
            return default
        try:
            return datetime.strptime(raw, "%Y-%m-%d").date()
        except ValueError:
            raise ValidationError({"detail": f"Data inválida em {param}. Use o formato YYYY-MM-DD."})

    date_from = _parse("date_from", today.replace(day=1))
    date_to = _parse("date_to", today)
    if date_from > date_to:
        raise ValidationError({"detail": "A data inicial não pode ser maior que a data final."})
    start = datetime.combine(date_from, datetime.min.time(), tzinfo=user_tz)
    end = datetime.combine(date_to, datetime.max.time(), tzinfo=user_tz)
    return date_from, date_to, start, end


def _get_workshop(request):
    workshop = tenant_of(request.user)
    if workshop is None:
        raise NotFound("Usuário da plataforma não possui oficina associada.")
    return workshop


def _payment_split_products_services(payment: Payment) -> tuple[Decimal, Decimal]:
    """Retorna (valor_produtos, valor_servicos) proporcional ao pagamento."""
    amount = _q2(payment.amount)
    if payment.sale_id:
        return amount, ZERO
    if not payment.service_order_id or payment.service_order is None:
        return ZERO, amount

    order = payment.service_order
    services_sub = sum((_q2(i.total_price) for i in order.services.all()), ZERO)
    products_sub = sum((_q2(i.total_price) for i in order.products.all()), ZERO)
    combined = services_sub + products_sub
    if combined <= 0:
        return ZERO, amount

    products_share = (amount * products_sub / combined).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    services_share = amount - products_share
    return products_share, services_share


def _month_end_datetime(month_date: date, user_tz) -> datetime:
    last_day = calendar.monthrange(month_date.year, month_date.month)[1]
    return datetime.combine(month_date.replace(day=last_day), datetime.max.time(), tzinfo=user_tz)


def _iter_months(date_from: date, date_to: date) -> list[date]:
    months = []
    cur = date_from.replace(day=1)
    end_month = date_to.replace(day=1)
    while cur <= end_month:
        months.append(cur)
        if cur.month == 12:
            cur = cur.replace(year=cur.year + 1, month=1)
        else:
            cur = cur.replace(month=cur.month + 1)
    return months


def _resolve_entries_period(request):
    user_tz = _resolve_tz(request)
    today = timezone.now().astimezone(user_tz).date()
    params = request.query_params

    def _parse_opt(names: tuple[str, ...]):
        for name in names:
            raw = (params.get(name) or "").strip()
            if raw:
                try:
                    return datetime.strptime(raw, "%Y-%m-%d").date()
                except ValueError:
                    raise ValidationError({name: "Data inválida. Use YYYY-MM-DD."})
        return None

    date_from = _parse_opt(("date_from", "due_from"))
    date_to = _parse_opt(("date_to", "due_to"))
    if date_from and date_to and date_from > date_to:
        raise ValidationError({"detail": "A data inicial não pode ser maior que a data final."})

    raw_ref = (params.get("reference_month") or "").strip()
    if raw_ref:
        try:
            ref_month = parse_reference_month(raw_ref)
        except ValueError as exc:
            raise ValidationError({"reference_month": str(exc)})
    elif date_from is not None:
        ref_month = date_from.replace(day=1)
    elif date_to is not None:
        ref_month = date_to.replace(day=1)
    else:
        ref_month = today.replace(day=1)

    return date_from, date_to, ref_month, today, user_tz


def _filter_entries_by_period(queryset, date_from, date_to, user_tz):
    if date_from is None and date_to is None:
        return queryset

    one_off_q = Q(is_recurring=False)
    if date_from is not None and date_to is not None:
        start = datetime.combine(date_from, datetime.min.time(), tzinfo=user_tz)
        end = datetime.combine(date_to, datetime.max.time(), tzinfo=user_tz)
        one_off_q &= (
            Q(due_date__range=(date_from, date_to))
            | Q(due_date__isnull=True, created_at__range=(start, end))
        )
    elif date_from is not None:
        start = datetime.combine(date_from, datetime.min.time(), tzinfo=user_tz)
        one_off_q &= (
            Q(due_date__gte=date_from)
            | Q(due_date__isnull=True, created_at__gte=start)
        )
    elif date_to is not None:
        end = datetime.combine(date_to, datetime.max.time(), tzinfo=user_tz)
        one_off_q &= (
            Q(due_date__lte=date_to)
            | Q(due_date__isnull=True, created_at__lte=end)
        )

    if date_to is not None:
        recurring_q = Q(is_recurring=True) & (
            Q(created_at__lte=_month_end_datetime(date_to, user_tz))
            | Q(_has_ref_payment=True)
        )
    else:
        recurring_q = Q(is_recurring=True)

    return queryset.filter(one_off_q | recurring_q)


class FinancialEntryViewSet(TenantViewSetMixin, viewsets.ModelViewSet):
    queryset = FinancialEntry.objects.select_related("pix_account", "created_by").all()
    serializer_class = FinancialEntrySerializer
    permission_classes = [IsManagerOrAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["entry_type", "category", "is_recurring"]
    search_fields = ["description", "counterparty", "notes"]
    ordering_fields = ["due_date", "amount", "created_at", "status"]
    ordering = ["-is_recurring", "due_date", "-created_at"]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request is not None:
            _, _, ref_month, _, _ = _resolve_entries_period(self.request)
            context["reference_month"] = ref_month
        return context

    def get_queryset(self):
        queryset = super().get_queryset()
        date_from, date_to, ref_month, today, user_tz = _resolve_entries_period(self.request)
        params = self.request.query_params

        ref_payments_qs = FinancialEntryPayment.objects.filter(
            reference_month=ref_month
        ).select_related("pix_account")
        queryset = queryset.prefetch_related(
            Prefetch("monthly_payments", queryset=ref_payments_qs, to_attr="ref_month_payments")
        ).annotate(
            _has_ref_payment=Exists(
                FinancialEntryPayment.objects.filter(
                    entry=OuterRef("pk"),
                    reference_month=ref_month,
                )
            )
        )

        queryset = _filter_entries_by_period(queryset, date_from, date_to, user_tz)

        status_param = (params.get("status") or "").strip()
        if status_param == FinancialEntry.Status.PAID:
            queryset = queryset.exclude(status=FinancialEntry.Status.CANCELLED).filter(
                Q(is_recurring=False, status=FinancialEntry.Status.PAID)
                | Q(is_recurring=True, _has_ref_payment=True)
            )
        elif status_param == FinancialEntry.Status.PENDING:
            queryset = queryset.exclude(status=FinancialEntry.Status.CANCELLED).filter(
                Q(is_recurring=False, status=FinancialEntry.Status.PENDING)
                | Q(is_recurring=True, _has_ref_payment=False)
            )
        elif status_param == FinancialEntry.Status.CANCELLED:
            queryset = queryset.filter(status=FinancialEntry.Status.CANCELLED)

        if params.get("overdue_only") == "true":
            queryset = queryset.filter(
                status=FinancialEntry.Status.PENDING,
                is_recurring=False,
                due_date__isnull=False,
                due_date__lt=today,
            )
        return queryset

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, ref_month, today, user_tz = _resolve_entries_period(request)

        qs = (
            FinancialEntry.objects.filter(workshop=workshop)
            .exclude(status=FinancialEntry.Status.CANCELLED)
            .annotate(
                _has_ref_payment=Exists(
                    FinancialEntryPayment.objects.filter(
                        entry=OuterRef("pk"),
                        reference_month=ref_month,
                    )
                )
            )
        )
        qs = _filter_entries_by_period(qs, date_from, date_to, user_tz)

        one_off_pending = qs.filter(is_recurring=False, status=FinancialEntry.Status.PENDING)
        recurring_qs = qs.filter(is_recurring=True)
        recurring_ids = list(recurring_qs.values_list("id", flat=True))
        payments_by_entry = {
            p.entry_id: p
            for p in FinancialEntryPayment.objects.filter(
                entry_id__in=recurring_ids,
                reference_month=ref_month,
            )
        }

        pending_payables = _q2(
            one_off_pending.filter(entry_type=FinancialEntry.EntryType.PAYABLE).aggregate(t=Sum("amount"))["t"]
        )
        pending_receivables = _q2(
            one_off_pending.filter(entry_type=FinancialEntry.EntryType.RECEIVABLE).aggregate(t=Sum("amount"))["t"]
        )
        overdue_payables = _q2(
            one_off_pending.filter(
                entry_type=FinancialEntry.EntryType.PAYABLE,
                due_date__isnull=False,
                due_date__lt=today,
            ).aggregate(t=Sum("amount"))["t"]
        )

        fixed_payables = ZERO
        fixed_payables_paid = ZERO
        fixed_payables_pending = ZERO

        for entry in recurring_qs:
            payment = payments_by_entry.get(entry.id)
            amt = _q2(payment.amount) if payment is not None else _q2(entry.amount)
            if entry.entry_type == FinancialEntry.EntryType.PAYABLE:
                fixed_payables += amt
                if payment is not None:
                    fixed_payables_paid += amt
                else:
                    fixed_payables_pending += amt
                    pending_payables += amt
            elif payment is None:
                pending_receivables += amt

        return Response({
            "reference_month": ref_month.strftime("%Y-%m"),
            "pending_payables": _fmt(pending_payables),
            "pending_receivables": _fmt(pending_receivables),
            "overdue_payables": _fmt(overdue_payables),
            "fixed_payables": _fmt(fixed_payables),
            "fixed_payables_paid": _fmt(fixed_payables_paid),
            "fixed_payables_pending": _fmt(fixed_payables_pending),
        })

    def _resolve_action_ref_month(self, request) -> date:
        user_tz = _resolve_tz(request)
        today = timezone.now().astimezone(user_tz).date()
        raw_ref = request.data.get("reference_month") or request.query_params.get("reference_month")
        try:
            return parse_reference_month(raw_ref, fallback=today)
        except ValueError as exc:
            raise ValidationError({"reference_month": str(exc)})

    @action(detail=True, methods=["post"], url_path="mark-paid")
    def mark_paid(self, request, pk=None):
        entry = self.get_object()
        if entry.status == FinancialEntry.Status.CANCELLED:
            return Response(
                {"detail": "Não é possível baixar um lançamento cancelado."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        payment_method = request.data.get("payment_method")
        valid_pm = payment_method if payment_method in PaymentMethod.values else None

        if entry.is_recurring:
            ref_month = self._resolve_action_ref_month(request)
            payment, _ = FinancialEntryPayment.objects.update_or_create(
                entry=entry,
                reference_month=ref_month,
                defaults={
                    "amount": entry.amount,
                    "paid_at": timezone.now(),
                    "payment_method": valid_pm or entry.payment_method,
                    "pix_account": entry.pix_account,
                    "paid_by": request.user if request.user.is_authenticated else None,
                },
            )
            if valid_pm and entry.payment_method != valid_pm:
                entry.payment_method = valid_pm
                entry.save(update_fields=["payment_method", "updated_at"])
            entry.ref_month_payments = [payment]
            entry._ref_month_override = ref_month
            serializer = self.get_serializer(entry)
            return Response(serializer.data)

        entry.status = FinancialEntry.Status.PAID
        entry.paid_at = timezone.now()
        if valid_pm:
            entry.payment_method = valid_pm
        entry.save(update_fields=["status", "paid_at", "payment_method", "updated_at"])
        return Response(self.get_serializer(entry).data)

    @action(detail=True, methods=["post"], url_path="reopen")
    def reopen(self, request, pk=None):
        entry = self.get_object()
        if entry.is_recurring:
            ref_month = self._resolve_action_ref_month(request)
            entry.monthly_payments.filter(reference_month=ref_month).delete()
            if entry.status == FinancialEntry.Status.CANCELLED:
                entry.status = FinancialEntry.Status.PENDING
                entry.save(update_fields=["status", "updated_at"])
            entry.ref_month_payments = []
            entry._ref_month_override = ref_month
            return Response(self.get_serializer(entry).data)

        entry.status = FinancialEntry.Status.PENDING
        entry.paid_at = None
        entry.save(update_fields=["status", "paid_at", "updated_at"])
        return Response(self.get_serializer(entry).data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        entry = self.get_object()
        entry.status = FinancialEntry.Status.CANCELLED
        entry.save(update_fields=["status", "updated_at"])
        return Response(self.get_serializer(entry).data)


class ServiceOrdersReportView(APIView):
    """Relatório detalhado de Ordens de Serviço e tempo médio de fechamento."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        orders = ServiceOrder.objects.filter(
            workshop=workshop,
            created_at__range=(start, end),
        )
        open_count = orders.filter(status=ServiceOrder.Status.OPEN).count()
        in_progress_count = orders.filter(status=ServiceOrder.Status.IN_PROGRESS).count()
        waiting_parts_count = orders.filter(status=ServiceOrder.Status.WAITING_PARTS).count()
        waiting_client_count = orders.filter(status=ServiceOrder.Status.WAITING_CLIENT).count()
        done_qs = orders.filter(status=ServiceOrder.Status.DONE)
        done_count = done_qs.count()
        cancelled_count = orders.filter(status=ServiceOrder.Status.CANCELLED).count()
        pending_open_total = open_count + waiting_parts_count + waiting_client_count

        avg_duration = (
            done_qs.filter(closed_at__isnull=False)
            .annotate(
                duration=ExpressionWrapper(
                    F("closed_at") - F("opened_at"),
                    output_field=DurationField(),
                )
            )
            .aggregate(avg_time=Avg("duration"))["avg_time"]
        )

        avg_hours = 0.0
        avg_days = 0.0
        if avg_duration is not None:
            total_seconds = max(0.0, avg_duration.total_seconds())
            avg_hours = round(total_seconds / 3600.0, 2)
            avg_days = round(total_seconds / 86400.0, 2)

        revenue_done = done_qs.aggregate(total=Sum("total_price"))["total"] or ZERO

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "counts": {
                "total": orders.count(),
                "open": open_count,
                "in_progress": in_progress_count,
                "waiting_parts": waiting_parts_count,
                "waiting_client": waiting_client_count,
                "pending_open": pending_open_total,
                "done": done_count,
                "cancelled": cancelled_count,
            },
            "avg_closing_hours": avg_hours,
            "avg_closing_days": avg_days,
            "revenue_done": _fmt(revenue_done),
        })


class ClientsVehiclesReportView(APIView):
    """Relatório de Clientes (novos vs cadastrados) e Veículos (cliente, cadastro e retorno)."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        clients_qs = Client.objects.filter(workshop=workshop, is_active=True)
        total_clients = clients_qs.count()
        new_clients = clients_qs.filter(created_at__range=(start, end)).count()

        vehicles_qs = (
            Vehicle.objects.filter(workshop=workshop, is_active=True)
            .select_related("owner")
            .annotate(
                total_orders=Count("service_orders", distinct=True),
            )
            .order_by("-total_orders", "owner__name")
        )

        orders_in_period_by_vehicle = {
            row["vehicle_id"]: row["cnt"]
            for row in (
                ServiceOrder.objects.filter(
                    workshop=workshop,
                    created_at__range=(start, end),
                )
                .values("vehicle_id")
                .annotate(cnt=Count("id"))
            )
        }

        items = []
        returning_count = 0
        new_vehicles_in_period = 0
        already_registered_count = 0

        for vehicle in vehicles_qs:
            is_new = start <= vehicle.created_at <= end
            already_registered = vehicle.created_at < start
            is_returning = vehicle.total_orders > 1
            if is_new:
                new_vehicles_in_period += 1
            if already_registered:
                already_registered_count += 1
            if is_returning:
                returning_count += 1

            items.append({
                "id": str(vehicle.id),
                "license_plate": vehicle.license_plate,
                "brand": vehicle.brand,
                "model": vehicle.model,
                "year": vehicle.year,
                "client_name": vehicle.owner.name if vehicle.owner_id else "—",
                "already_registered": already_registered,
                "is_returning": is_returning,
                "total_orders": vehicle.total_orders,
                "orders_in_period": orders_in_period_by_vehicle.get(vehicle.id, 0),
                "created_at": vehicle.created_at.isoformat(),
            })

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "clients": {
                "new_in_period": new_clients,
                "total_registered": total_clients,
            },
            "vehicles": {
                "total_registered": len(items),
                "new_in_period": new_vehicles_in_period,
                "already_registered": already_registered_count,
                "returning_count": returning_count,
                "items": items,
            },
        })


class BudgetsReportView(APIView):
    """Relatório de Orçamentos (aprovados, recusados, taxa de conversão e motivos de recusa)."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        qs = Budget.objects.filter(workshop=workshop, created_at__range=(start, end))
        total = qs.count()
        pending = qs.filter(status=Budget.Status.PENDING).count()
        approved_qs = qs.filter(status=Budget.Status.APPROVED)
        rejected_qs = qs.filter(status=Budget.Status.REJECTED)
        approved = approved_qs.count()
        rejected = rejected_qs.count()

        decided = approved + rejected
        conversion_rate = _pct(Decimal(approved), Decimal(decided)) if decided > 0 else "0.00"

        rejection_reasons = [
            {
                "reason": row["rejection_reason"] or "Sem motivo informado",
                "count": row["count"],
                "total_value": _fmt(row["total_value"]),
            }
            for row in (
                rejected_qs.values("rejection_reason")
                .annotate(count=Count("id"), total_value=Sum("total_price"))
                .order_by("-count")
            )
        ]

        recent = [
            {
                "id": str(b.id),
                "number": b.number,
                "client_name": b.display_client_name,
                "vehicle_label": b.vehicle_label or (str(b.vehicle) if b.vehicle_id else "—"),
                "status": b.status,
                "status_label": b.get_status_display(),
                "rejection_reason": b.rejection_reason,
                "total_price": _fmt(b.total_price),
                "created_at": b.created_at.isoformat(),
            }
            for b in qs.select_related("client", "vehicle")
        ]

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "summary": {
                "total": total,
                "pending": pending,
                "approved": approved,
                "rejected": rejected,
                "conversion_rate": conversion_rate,
                "approved_value": _fmt(approved_qs.aggregate(t=Sum("total_price"))["t"]),
                "rejected_value": _fmt(rejected_qs.aggregate(t=Sum("total_price"))["t"]),
            },
            "rejection_reasons": rejection_reasons,
            "items": recent,
        })


class ServicesReportView(APIView):
    """Relatório de Serviços: categorias, comissão por técnico e serviços terceirizados."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        items = (
            ServiceOrderService.objects.filter(
                service_order__workshop=workshop,
                service_order__created_at__range=(start, end),
            )
            .exclude(service_order__status=ServiceOrder.Status.CANCELLED)
            .select_related("service", "mechanic", "service_order")
        )

        by_category_map = defaultdict(lambda: {"quantity": 0, "revenue": ZERO})
        by_mechanic_map = defaultdict(
            lambda: {
                "mechanic_name": "",
                "orders": set(),
                "services_count": 0,
                "revenue": ZERO,
                "commission_total": ZERO,
            }
        )
        outsourced_items = []
        outsourced_revenue = ZERO
        outsourced_cost = ZERO

        for item in items:
            revenue = _q2(item.total_price)
            category = (item.service.category or "").strip() or "Sem categoria"
            by_category_map[category]["quantity"] += 1
            by_category_map[category]["revenue"] += revenue

            if item.mechanic_id and item.mechanic:
                pct = (
                    item.service.commission_percentage
                    if item.service.commission_percentage is not None
                    else item.mechanic.commission_percentage
                ) or ZERO
                commission = (revenue * pct / Decimal("100")).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                entry = by_mechanic_map[str(item.mechanic_id)]
                entry["mechanic_name"] = item.mechanic.name
                entry["orders"].add(item.service_order_id)
                entry["services_count"] += 1
                entry["revenue"] += revenue
                entry["commission_total"] += commission

            if item.service.is_outsourced:
                cost = _q2(item.service.outsourced_cost)
                outsourced_revenue += revenue
                outsourced_cost += cost
                outsourced_items.append({
                    "service_name": item.service.name,
                    "category": category,
                    "order_number": item.service_order.number,
                    "revenue": _fmt(revenue),
                    "outsourced_cost": _fmt(cost),
                    "margin": _fmt(revenue - cost),
                })

        by_category = [
            {
                "category": cat,
                "quantity": data["quantity"],
                "revenue": _fmt(data["revenue"]),
            }
            for cat, data in sorted(
                by_category_map.items(), key=lambda pair: pair[1]["revenue"], reverse=True
            )
        ]

        commissions_by_mechanic = [
            {
                "mechanic_id": mech_id,
                "mechanic_name": data["mechanic_name"],
                "orders_count": len(data["orders"]),
                "services_count": data["services_count"],
                "revenue": _fmt(data["revenue"]),
                "avg_commission_pct": _pct(data["commission_total"], data["revenue"]),
                "commission_total": _fmt(data["commission_total"]),
            }
            for mech_id, data in sorted(
                by_mechanic_map.items(), key=lambda pair: pair[1]["commission_total"], reverse=True
            )
        ]

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "by_category": by_category,
            "commissions_by_mechanic": commissions_by_mechanic,
            "outsourced": {
                "count": len(outsourced_items),
                "revenue": _fmt(outsourced_revenue),
                "cost": _fmt(outsourced_cost),
                "margin": _fmt(outsourced_revenue - outsourced_cost),
                "items": outsourced_items,
            },
        })


class ProductsReportView(APIView):
    """Relatório de Produtos: estoque atual, mais vendidos, lucro e por fornecedor (sem NF)."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        products_qs = Product.objects.filter(workshop=workshop, is_active=True).order_by("name")
        total_units = 0
        stock_cost_value = ZERO
        stock_sale_value = ZERO
        low_stock_count = 0
        current_stock = []
        supplier_map = defaultdict(
            lambda: {
                "products_count": 0,
                "stock_units": 0,
                "sold_quantity": 0,
                "revenue": ZERO,
                "cost": ZERO,
            }
        )

        for prod in products_qs:
            supplier = (prod.supplier or "").strip() or "Sem fornecedor"
            total_units += prod.stock_quantity
            stock_cost_value += _q2(prod.cost_price) * prod.stock_quantity
            stock_sale_value += _q2(prod.sale_price) * prod.stock_quantity
            is_low = prod.min_stock_quantity is not None and prod.stock_quantity <= prod.min_stock_quantity
            if is_low:
                low_stock_count += 1

            supplier_map[supplier]["products_count"] += 1
            supplier_map[supplier]["stock_units"] += prod.stock_quantity

            current_stock.append({
                "id": str(prod.id),
                "name": prod.name,
                "supplier": supplier,
                "stock_quantity": prod.stock_quantity,
                "min_stock_quantity": prod.min_stock_quantity,
                "cost_price": _fmt(prod.cost_price),
                "sale_price": _fmt(prod.sale_price),
                "is_low_stock": is_low,
            })

        sold_map = defaultdict(
            lambda: {
                "name": "",
                "supplier": "Sem fornecedor",
                "quantity": 0,
                "revenue": ZERO,
                "cost": ZERO,
            }
        )

        os_products = (
            ServiceOrderProduct.objects.filter(
                service_order__workshop=workshop,
                service_order__created_at__range=(start, end),
            )
            .exclude(service_order__status=ServiceOrder.Status.CANCELLED)
            .select_related("product")
        )
        for item in os_products:
            prod = item.product
            key = str(prod.id)
            supplier = (prod.supplier or "").strip() or "Sem fornecedor"
            rev = _q2(item.total_price)
            cost = _q2(prod.cost_price) * item.quantity
            sold_map[key]["name"] = prod.name
            sold_map[key]["supplier"] = supplier
            sold_map[key]["quantity"] += item.quantity
            sold_map[key]["revenue"] += rev
            sold_map[key]["cost"] += cost

            supplier_map[supplier]["sold_quantity"] += item.quantity
            supplier_map[supplier]["revenue"] += rev
            supplier_map[supplier]["cost"] += cost

        sale_products = (
            SaleProduct.objects.filter(
                sale__workshop=workshop,
                sale__created_at__range=(start, end),
            )
            .exclude(sale__status=Sale.Status.CANCELLED)
            .select_related("product")
        )
        for item in sale_products:
            prod = item.product
            key = str(prod.id)
            supplier = (prod.supplier or "").strip() or "Sem fornecedor"
            rev = _q2(item.total_price)
            cost = _q2(prod.cost_price) * item.quantity
            sold_map[key]["name"] = prod.name
            sold_map[key]["supplier"] = supplier
            sold_map[key]["quantity"] += item.quantity
            sold_map[key]["revenue"] += rev
            sold_map[key]["cost"] += cost

            supplier_map[supplier]["sold_quantity"] += item.quantity
            supplier_map[supplier]["revenue"] += rev
            supplier_map[supplier]["cost"] += cost

        top_sold = []
        total_sold_revenue = ZERO
        total_sold_cost = ZERO
        for data in sorted(sold_map.values(), key=lambda d: d["revenue"], reverse=True):
            profit = data["revenue"] - data["cost"]
            total_sold_revenue += data["revenue"]
            total_sold_cost += data["cost"]
            top_sold.append({
                "name": data["name"],
                "supplier": data["supplier"],
                "quantity": data["quantity"],
                "revenue": _fmt(data["revenue"]),
                "cost": _fmt(data["cost"]),
                "profit": _fmt(profit),
                "margin_pct": _pct(profit, data["revenue"]),
            })

        by_supplier = [
            {
                "supplier": sup,
                "products_count": data["products_count"],
                "stock_units": data["stock_units"],
                "sold_quantity": data["sold_quantity"],
                "revenue": _fmt(data["revenue"]),
                "cost": _fmt(data["cost"]),
                "profit": _fmt(data["revenue"] - data["cost"]),
            }
            for sup, data in sorted(
                supplier_map.items(), key=lambda pair: pair[1]["revenue"], reverse=True
            )
        ]

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "stock_summary": {
                "total_products": len(current_stock),
                "total_units": total_units,
                "stock_cost_value": _fmt(stock_cost_value),
                "stock_sale_value": _fmt(stock_sale_value),
                "low_stock_count": low_stock_count,
                "sold_revenue": _fmt(total_sold_revenue),
                "sold_cost": _fmt(total_sold_cost),
                "sold_profit": _fmt(total_sold_revenue - total_sold_cost),
            },
            "top_sold": top_sold,
            "by_supplier": by_supplier,
            "current_stock": current_stock,
        })


class CashSummaryReportView(APIView):
    """Caixa detalhado: Produtos vs Serviços por forma de pagamento, conta PIX, maquininha, descontos e taxas."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        date_from, date_to, start, end = _parse_period(request)

        payments = (
            Payment.objects.filter(
                workshop=workshop,
                paid_at__range=(start, end),
            )
            .select_related("machine", "pix_account", "service_order", "sale")
            .prefetch_related("service_order__services", "service_order__products")
        )

        by_method = {
            key: {
                "method": key,
                "label": label,
                "products_total": ZERO,
                "services_total": ZERO,
                "gross_total": ZERO,
                "fees_total": ZERO,
                "net_total": ZERO,
                "count": 0,
            }
            for key, label in PaymentMethod.choices
        }
        by_machine = {}
        by_pix_account = {}

        gross_total = ZERO
        fees_total = ZERO
        net_total = ZERO
        products_total = ZERO
        services_total = ZERO

        for p in payments:
            prod_share, serv_share = _payment_split_products_services(p)
            amt = _q2(p.amount)
            fee = _q2(p.fee_amount)
            net = _q2(p.net_amount)

            gross_total += amt
            fees_total += fee
            net_total += net
            products_total += prod_share
            services_total += serv_share

            m = by_method[p.method]
            m["products_total"] += prod_share
            m["services_total"] += serv_share
            m["gross_total"] += amt
            m["fees_total"] += fee
            m["net_total"] += net
            m["count"] += 1

            if p.machine_id and p.machine:
                mid = str(p.machine_id)
                if mid not in by_machine:
                    by_machine[mid] = {
                        "machine_id": mid,
                        "machine_name": p.machine.name,
                        "products_total": ZERO,
                        "services_total": ZERO,
                        "gross_total": ZERO,
                        "fees_total": ZERO,
                        "net_total": ZERO,
                        "count": 0,
                    }
                bm = by_machine[mid]
                bm["products_total"] += prod_share
                bm["services_total"] += serv_share
                bm["gross_total"] += amt
                bm["fees_total"] += fee
                bm["net_total"] += net
                bm["count"] += 1

            if p.pix_account_id and p.pix_account:
                pid = str(p.pix_account_id)
                if pid not in by_pix_account:
                    by_pix_account[pid] = {
                        "pix_account_id": pid,
                        "pix_account_name": p.pix_account.name,
                        "pix_key": p.pix_account.pix_key,
                        "products_total": ZERO,
                        "services_total": ZERO,
                        "total": ZERO,
                        "count": 0,
                    }
                bp = by_pix_account[pid]
                bp["products_total"] += prod_share
                bp["services_total"] += serv_share
                bp["total"] += amt
                bp["count"] += 1

        # Descontos aplicados no período (OS + Vendas não canceladas)
        os_qs = ServiceOrder.objects.filter(
            workshop=workshop, created_at__range=(start, end)
        ).exclude(status=ServiceOrder.Status.CANCELLED)
        sales_qs = Sale.objects.filter(
            workshop=workshop, created_at__range=(start, end)
        ).exclude(status=Sale.Status.CANCELLED)

        discounts_total = (
            _q2(os_qs.aggregate(t=Sum("discount"))["t"])
            + _q2(sales_qs.aggregate(t=Sum("discount"))["t"])
            + _q2(ServiceOrderService.objects.filter(service_order__in=os_qs).aggregate(t=Sum("discount"))["t"])
            + _q2(ServiceOrderProduct.objects.filter(service_order__in=os_qs).aggregate(t=Sum("discount"))["t"])
            + _q2(SaleProduct.objects.filter(sale__in=sales_qs).aggregate(t=Sum("discount"))["t"])
        )

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "summary": {
                "gross_revenue": _fmt(gross_total),
                "fees_total": _fmt(fees_total),
                "net_revenue": _fmt(net_total),
                "discounts_total": _fmt(discounts_total),
                "products_total": _fmt(products_total),
                "services_total": _fmt(services_total),
                "payments_count": payments.count(),
            },
            "methods": [
                {
                    "method": row["method"],
                    "label": row["label"],
                    "products_total": _fmt(row["products_total"]),
                    "services_total": _fmt(row["services_total"]),
                    "gross_total": _fmt(row["gross_total"]),
                    "fees_total": _fmt(row["fees_total"]),
                    "net_total": _fmt(row["net_total"]),
                    "count": row["count"],
                }
                for row in by_method.values()
            ],
            "by_machine": [
                {
                    "machine_id": row["machine_id"],
                    "machine_name": row["machine_name"],
                    "products_total": _fmt(row["products_total"]),
                    "services_total": _fmt(row["services_total"]),
                    "gross_total": _fmt(row["gross_total"]),
                    "fees_total": _fmt(row["fees_total"]),
                    "net_total": _fmt(row["net_total"]),
                    "count": row["count"],
                }
                for row in sorted(by_machine.values(), key=lambda r: r["gross_total"], reverse=True)
            ],
            "by_pix_account": [
                {
                    "pix_account_id": row["pix_account_id"],
                    "pix_account_name": row["pix_account_name"],
                    "pix_key": row["pix_key"],
                    "products_total": _fmt(row["products_total"]),
                    "services_total": _fmt(row["services_total"]),
                    "total": _fmt(row["total"]),
                    "count": row["count"],
                }
                for row in sorted(by_pix_account.values(), key=lambda r: r["total"], reverse=True)
            ],
        })


class CashFlowReportView(APIView):
    """Regime de Caixa: entradas e saídas efetivamente pagas/recebidas por data."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        user_tz = _resolve_tz(request)
        date_from, date_to, start, end = _parse_period(request)

        daily_map = defaultdict(lambda: {"inflows": ZERO, "outflows": ZERO})
        movements = []

        payments = Payment.objects.filter(
            workshop=workshop,
            paid_at__range=(start, end),
        ).select_related("service_order", "sale")

        for p in payments:
            day_str = p.paid_at.astimezone(user_tz).date().isoformat()
            net = _q2(p.net_amount)
            daily_map[day_str]["inflows"] += net
            origin = f"Venda #{p.sale.number}" if p.sale_id else f"OS #{p.service_order.number}"
            movements.append({
                "date": p.paid_at.isoformat(),
                "type": "INFLOW",
                "description": f"{origin} — {p.get_method_display()}",
                "category": "Recebimento",
                "amount": _fmt(net),
            })

        paid_entries = FinancialEntry.objects.filter(
            workshop=workshop,
            is_recurring=False,
            status=FinancialEntry.Status.PAID,
            paid_at__range=(start, end),
        )
        for entry in paid_entries:
            day_str = entry.paid_at.astimezone(user_tz).date().isoformat()
            amt = _q2(entry.amount)
            if entry.entry_type == FinancialEntry.EntryType.RECEIVABLE:
                daily_map[day_str]["inflows"] += amt
                mtype = "INFLOW"
            else:
                daily_map[day_str]["outflows"] += amt
                mtype = "OUTFLOW"
            movements.append({
                "date": entry.paid_at.isoformat(),
                "type": mtype,
                "description": entry.description,
                "category": entry.get_category_display(),
                "amount": _fmt(amt),
            })

        paid_recurring = (
            FinancialEntryPayment.objects.filter(
                entry__workshop=workshop,
                entry__is_recurring=True,
                paid_at__range=(start, end),
            )
            .exclude(entry__status=FinancialEntry.Status.CANCELLED)
            .select_related("entry")
        )
        for payment in paid_recurring:
            entry = payment.entry
            day_str = payment.paid_at.astimezone(user_tz).date().isoformat()
            amt = _q2(payment.amount)
            if entry.entry_type == FinancialEntry.EntryType.RECEIVABLE:
                daily_map[day_str]["inflows"] += amt
                mtype = "INFLOW"
            else:
                daily_map[day_str]["outflows"] += amt
                mtype = "OUTFLOW"
            movements.append({
                "date": payment.paid_at.isoformat(),
                "type": mtype,
                "description": f"{entry.description} (Ref. {payment.reference_month.strftime('%m/%Y')})",
                "category": entry.get_category_display(),
                "amount": _fmt(amt),
            })

        total_inflows = ZERO
        total_outflows = ZERO
        accumulated = ZERO
        daily = []

        for day_str in sorted(daily_map.keys()):
            inf = daily_map[day_str]["inflows"]
            out = daily_map[day_str]["outflows"]
            net = inf - out
            total_inflows += inf
            total_outflows += out
            accumulated += net
            daily.append({
                "date": day_str,
                "inflows": _fmt(inf),
                "outflows": _fmt(out),
                "net": _fmt(net),
                "accumulated": _fmt(accumulated),
            })

        today = timezone.now().astimezone(user_tz).date()
        current_month = today.replace(day=1)
        one_off_pending = FinancialEntry.objects.filter(
            workshop=workshop,
            is_recurring=False,
            status=FinancialEntry.Status.PENDING,
        )
        recurring_unpaid = (
            FinancialEntry.objects.filter(
                workshop=workshop,
                is_recurring=True,
            )
            .exclude(status=FinancialEntry.Status.CANCELLED)
            .exclude(monthly_payments__reference_month=current_month)
        )
        pending_payables = _q2(
            one_off_pending.filter(entry_type=FinancialEntry.EntryType.PAYABLE).aggregate(t=Sum("amount"))["t"]
        ) + _q2(
            recurring_unpaid.filter(entry_type=FinancialEntry.EntryType.PAYABLE).aggregate(t=Sum("amount"))["t"]
        )
        pending_receivables = _q2(
            one_off_pending.filter(entry_type=FinancialEntry.EntryType.RECEIVABLE).aggregate(t=Sum("amount"))["t"]
        ) + _q2(
            recurring_unpaid.filter(entry_type=FinancialEntry.EntryType.RECEIVABLE).aggregate(t=Sum("amount"))["t"]
        )
        overdue_payables = _q2(
            one_off_pending.filter(
                entry_type=FinancialEntry.EntryType.PAYABLE,
                due_date__isnull=False,
                due_date__lt=today,
            ).aggregate(t=Sum("amount"))["t"]
        )

        movements.sort(key=lambda m: m["date"], reverse=True)

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "summary": {
                "total_inflows": _fmt(total_inflows),
                "total_outflows": _fmt(total_outflows),
                "net_cash_flow": _fmt(total_inflows - total_outflows),
                "pending_payables": _fmt(pending_payables),
                "pending_receivables": _fmt(pending_receivables),
                "overdue_payables": _fmt(overdue_payables),
            },
            "daily": daily,
            "movements": movements,
        })


class DreReportView(APIView):
    """Demonstrativo Gerencial (DRE) com % de cada custo operacional."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        workshop = _get_workshop(request)
        user_tz = _resolve_tz(request)
        date_from, date_to, start, end = _parse_period(request)

        os_qs = ServiceOrder.objects.filter(
            workshop=workshop, created_at__range=(start, end)
        ).exclude(status=ServiceOrder.Status.CANCELLED)
        sales_qs = Sale.objects.filter(
            workshop=workshop, created_at__range=(start, end)
        ).exclude(status=Sale.Status.CANCELLED)

        os_services = ServiceOrderService.objects.filter(service_order__in=os_qs).select_related(
            "service", "mechanic"
        )
        os_products = ServiceOrderProduct.objects.filter(service_order__in=os_qs).select_related("product")
        sale_products = SaleProduct.objects.filter(sale__in=sales_qs).select_related("product")

        one_off_entries = (
            FinancialEntry.objects.filter(workshop=workshop, is_recurring=False)
            .exclude(status=FinancialEntry.Status.CANCELLED)
            .filter(
                Q(due_date__range=(date_from, date_to))
                | Q(due_date__isnull=True, created_at__range=(start, end))
                | Q(status=FinancialEntry.Status.PAID, paid_at__range=(start, end))
            )
            .distinct()
        )

        period_months = _iter_months(date_from, date_to)
        recurring_entries = list(
            FinancialEntry.objects.filter(
                workshop=workshop,
                is_recurring=True,
                created_at__lte=end,
            ).exclude(status=FinancialEntry.Status.CANCELLED)
        )
        recurring_payments_map = {
            (p.entry_id, p.reference_month): p
            for p in FinancialEntryPayment.objects.filter(
                entry__in=recurring_entries,
                reference_month__in=period_months,
            )
        }

        other_receivables = _q2(
            one_off_entries.filter(
                entry_type=FinancialEntry.EntryType.RECEIVABLE
            ).aggregate(t=Sum("amount"))["t"]
        )

        by_cat = defaultdict(lambda: {"total": ZERO, "paid": ZERO, "pending": ZERO})
        payables_total = ZERO
        payables_paid = ZERO
        payables_pending = ZERO

        for entry in one_off_entries.filter(entry_type=FinancialEntry.EntryType.PAYABLE):
            amt = _q2(entry.amount)
            payables_total += amt
            by_cat[entry.category]["total"] += amt
            if entry.status == FinancialEntry.Status.PAID:
                payables_paid += amt
                by_cat[entry.category]["paid"] += amt
            else:
                payables_pending += amt
                by_cat[entry.category]["pending"] += amt

        for entry in recurring_entries:
            for month in period_months:
                payment = recurring_payments_map.get((entry.id, month))
                month_cutoff = min(end, _month_end_datetime(month, user_tz))
                if payment is None and entry.created_at > month_cutoff:
                    continue
                amt = _q2(payment.amount) if payment is not None else _q2(entry.amount)
                if entry.entry_type == FinancialEntry.EntryType.RECEIVABLE:
                    other_receivables += amt
                else:
                    payables_total += amt
                    by_cat[entry.category]["total"] += amt
                    if payment is not None:
                        payables_paid += amt
                        by_cat[entry.category]["paid"] += amt
                    else:
                        payables_pending += amt
                        by_cat[entry.category]["pending"] += amt

        gross_services = sum((_q2(i.price) for i in os_services), ZERO)
        gross_products = (
            sum((_q2(i.price) * i.quantity for i in os_products), ZERO)
            + sum((_q2(i.price) * i.quantity for i in sale_products), ZERO)
        )
        gross_total = gross_services + gross_products + other_receivables

        discounts_total = (
            _q2(os_qs.aggregate(t=Sum("discount"))["t"])
            + _q2(sales_qs.aggregate(t=Sum("discount"))["t"])
            + sum((_q2(i.discount) for i in os_services), ZERO)
            + sum((_q2(i.discount) for i in os_products), ZERO)
            + sum((_q2(i.discount) for i in sale_products), ZERO)
        )

        payments = Payment.objects.filter(workshop=workshop, paid_at__range=(start, end))
        payment_totals = payments.aggregate(
            gross=Sum("amount"),
            fees=Sum("fee_amount"),
            net=Sum("net_amount"),
        )
        machine_fees_total = _q2(payment_totals["fees"])
        cash_received_gross = _q2(payment_totals["gross"])
        cash_received_net = _q2(payment_totals["net"])

        net_revenue = max(ZERO, gross_total - discounts_total - machine_fees_total)

        # Custos operacionais (Regime de Competência: inclui pagos e pendentes do período + despesas fixas)
        parts_cmv = (
            sum((_q2(i.product.cost_price) * i.quantity for i in os_products), ZERO)
            + sum((_q2(i.product.cost_price) * i.quantity for i in sale_products), ZERO)
        )
        commissions_calc = ZERO
        outsourced_calc = ZERO
        for item in os_services:
            item_rev = _q2(item.total_price)
            if item.mechanic_id and item.mechanic:
                pct = (
                    item.service.commission_percentage
                    if item.service.commission_percentage is not None
                    else item.mechanic.commission_percentage
                ) or ZERO
                commissions_calc += (item_rev * pct / Decimal("100")).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            if item.service.is_outsourced:
                outsourced_calc += _q2(item.service.outsourced_cost)

        parts_cost = parts_cmv + by_cat[FinancialEntry.Category.PARTS]["total"]
        commission_cost = commissions_calc + by_cat[FinancialEntry.Category.COMMISSION]["total"]

        payroll_entries = by_cat[FinancialEntry.Category.PAYROLL]["total"]
        if payroll_entries > 0:
            payroll_cost = payroll_entries
            payroll_source = "entries"
        else:
            payroll_cost = _q2(
                Employee.objects.filter(workshop=workshop, is_active=True).aggregate(
                    t=Sum("base_salary")
                )["t"]
            )
            payroll_source = "base_salary"

        outsourced_cost = outsourced_calc + by_cat[FinancialEntry.Category.OUTSOURCED_SERVICE]["total"]
        fixed_expenses_cost = by_cat[FinancialEntry.Category.FIXED_EXPENSE]["total"]
        other_operating_cost = (
            by_cat[FinancialEntry.Category.TAXES]["total"]
            + by_cat[FinancialEntry.Category.OTHER]["total"]
        )

        total_operating_costs = (
            parts_cost
            + commission_cost
            + payroll_cost
            + outsourced_cost
            + fixed_expenses_cost
            + other_operating_cost
        )
        net_profit = net_revenue - total_operating_costs

        base_for_pct = gross_total if gross_total > 0 else cash_received_gross

        costs_breakdown = [
            {
                "key": "parts",
                "label": "Peças (CMV + compras)",
                "amount": _fmt(parts_cost),
                "percentage": _pct(parts_cost, base_for_pct),
            },
            {
                "key": "commissions",
                "label": "Comissões de técnicos",
                "amount": _fmt(commission_cost),
                "percentage": _pct(commission_cost, base_for_pct),
            },
            {
                "key": "payroll",
                "label": "Folha de pagamento",
                "amount": _fmt(payroll_cost),
                "percentage": _pct(payroll_cost, base_for_pct),
                "source": payroll_source,
            },
            {
                "key": "outsourced_services",
                "label": "Serviços terceirizados",
                "amount": _fmt(outsourced_cost),
                "percentage": _pct(outsourced_cost, base_for_pct),
            },
            {
                "key": "fixed_expenses",
                "label": "Despesas fixas",
                "amount": _fmt(fixed_expenses_cost),
                "percentage": _pct(fixed_expenses_cost, base_for_pct),
            },
            {
                "key": "other_expenses",
                "label": "Impostos / taxas / outros",
                "amount": _fmt(other_operating_cost),
                "percentage": _pct(other_operating_cost, base_for_pct),
            },
        ]

        return Response({
            "period": {"date_from": date_from.isoformat(), "date_to": date_to.isoformat()},
            "revenue": {
                "gross_services": _fmt(gross_services),
                "gross_products": _fmt(gross_products),
                "other_receivables": _fmt(other_receivables),
                "gross_total": _fmt(gross_total),
                "discounts_total": _fmt(discounts_total),
                "machine_fees_total": _fmt(machine_fees_total),
                "net_revenue": _fmt(net_revenue),
                "cash_received_gross": _fmt(cash_received_gross),
                "cash_received_net": _fmt(cash_received_net),
            },
            "entries_summary": {
                "payables_total": _fmt(payables_total),
                "payables_paid": _fmt(payables_paid),
                "payables_pending": _fmt(payables_pending),
                "receivables_total": _fmt(other_receivables),
            },
            "operating_costs": costs_breakdown,
            "total_operating_costs": _fmt(total_operating_costs),
            "total_operating_costs_pct": _pct(total_operating_costs, base_for_pct),
            "net_profit": _fmt(net_profit),
            "net_margin_pct": _pct(net_profit, base_for_pct),
        })
