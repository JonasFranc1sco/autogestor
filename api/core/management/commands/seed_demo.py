from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.utils import timezone

from budgets.models import Budget
from clients.models import Client
from core.models import Workshop
from employees.models import Employee
from finance.models import FinancialEntry, FinancialEntryPayment
from payments.models import Payment, PaymentMachine, PaymentMachineFee, PaymentMethod, PixAccount
from products.models import Product
from sales.models import Sale, SaleProduct
from service_order.models import ServiceOrder, ServiceOrderProduct, ServiceOrderService
from services.models import Service
from users.models import Role, User
from vehicles.models import Vehicle


FIRST_NAMES = [
    "Marcos", "Roberto", "Carlos", "André", "Paulo", "Lucas", "Fernando", "Diego", "Rafael", "Bruno",
    "Tiago", "Rodrigo", "Fábio", "Marcelo", "Leandro", "Vinícius", "Alexandre", "Eduardo", "Matheus", "Guilherme",
    "Daniel", "Henrique", "Samuel", "Leonardo", "Vitor", "Caio", "Igor", "Otávio", "Murilo", "Renato",
    "João", "Maria", "Pedro", "Ana", "Fernanda", "Ricardo", "Juliana", "Gustavo", "Patrícia", "Camila",
    "Letícia", "Felipe", "Amanda", "Larissa", "Gabriel", "Beatriz", "Mariana", "Gabriela", "Aline", "Vanessa",
]

LAST_NAMES = [
    "Silva", "Oliveira", "Santos", "Souza", "Pereira", "Lima", "Gomes", "Costa", "Almeida", "Ribeiro",
    "Carvalho", "Rodrigues", "Martins", "Ferreira", "Araújo", "Barbosa", "Cardoso", "Rocha", "Dias", "Castro",
    "Campos", "Teixeira", "Correia", "Melo", "Mendes", "Moreira", "Freitas", "Vieira", "Monteiro", "Nunes",
]

EMPLOYEE_ROLES = [
    "Mecânico", "Alinhador", "Eletricista", "Suspensão", "Motor", "Freios", "Injeção", "Câmbio", "Diagnóstico", "Auxiliar",
    "Arrefecimento", "Direção", "Escapamento", "Embreagem", "Ar-Condicionado", "Baterias", "Retífica", "Cabeçote", "Pneus", "Revisão",
]

VEHICLE_CATALOG = [
    ("Volkswagen", "Gol"), ("Volkswagen", "Polo"), ("Volkswagen", "Virtus"), ("Volkswagen", "T-Cross"), ("Volkswagen", "Nivus"), ("Volkswagen", "Saveiro"),
    ("Chevrolet", "Onix"), ("Chevrolet", "Tracker"), ("Chevrolet", "Cruze"), ("Chevrolet", "Spin"), ("Chevrolet", "S10"), ("Chevrolet", "Montana"),
    ("Fiat", "Argo"), ("Fiat", "Mobi"), ("Fiat", "Cronos"), ("Fiat", "Pulse"), ("Fiat", "Fastback"), ("Fiat", "Strada"), ("Fiat", "Toro"),
    ("Hyundai", "HB20"), ("Hyundai", "HB20S"), ("Hyundai", "Creta"), ("Hyundai", "Tucson"),
    ("Toyota", "Corolla"), ("Toyota", "Hilux"), ("Toyota", "Yaris"), ("Toyota", "Corolla Cross"), ("Toyota", "SW4"),
    ("Honda", "Civic"), ("Honda", "HR-V"), ("Honda", "City"), ("Honda", "Fit"),
    ("Renault", "Kwid"), ("Renault", "Sandero"), ("Renault", "Logan"), ("Renault", "Duster"), ("Renault", "Oroch"),
    ("Jeep", "Renegade"), ("Jeep", "Compass"), ("Jeep", "Commander"),
    ("Nissan", "Kicks"), ("Nissan", "Versa"), ("Nissan", "Sentra"),
    ("Ford", "Ka"), ("Ford", "Ranger"), ("Ford", "EcoSport"),
    ("Peugeot", "208"), ("Peugeot", "2008"), ("Citroën", "C3"), ("Citroën", "C4 Cactus"),
]

VEHICLE_COLORS = ["Branco", "Prata", "Preto", "Cinza", "Vermelho", "Azul", "Verde"]

PRODUCT_BASES = [
    ("Filtro de Óleo", "Mann Filter", Decimal("20.00"), Decimal("45.00")),
    ("Filtro de Ar do Motor", "Tecfil", Decimal("25.00"), Decimal("55.00")),
    ("Filtro de Combustível", "Mahle", Decimal("18.00"), Decimal("40.00")),
    ("Filtro de Cabine (Ar-Condicionado)", "Bosch", Decimal("22.00"), Decimal("50.00")),
    ("Óleo Motor 5W30 Sintético 1L", "Mobil", Decimal("32.00"), Decimal("65.00")),
    ("Óleo Motor 10W40 Semissintético 1L", "Castrol", Decimal("28.00"), Decimal("58.00")),
    ("Jogo de Pastilhas de Freio Dianteiro", "Cobreq", Decimal("65.00"), Decimal("140.00")),
    ("Par de Discos de Freio Ventilado", "Fremax", Decimal("160.00"), Decimal("320.00")),
    ("Fluido de Freio DOT 4 500ml", "Varga", Decimal("19.00"), Decimal("42.00")),
    ("Jogo de Velas de Ignição", "NGK", Decimal("75.00"), Decimal("160.00")),
    ("Jogo de Cabos de Vela", "NGK", Decimal("90.00"), Decimal("190.00")),
    ("Bobina de Ignição", "Bosch", Decimal("145.00"), Decimal("290.00")),
    ("Correia Dentada", "Gates", Decimal("55.00"), Decimal("120.00")),
    ("Tensor da Correia Dentada", "SKF", Decimal("85.00"), Decimal("180.00")),
    ("Correia do Alternador (Poli-V)", "Continental", Decimal("40.00"), Decimal("90.00")),
    ("Bomba d'Água", "Urba", Decimal("110.00"), Decimal("230.00")),
    ("Válvula Termostática", "MTE-Thomson", Decimal("60.00"), Decimal("130.00")),
    ("Aditivo de Radiador Concentrado 1L", "Paraflu", Decimal("20.00"), Decimal("45.00")),
    ("Amortecedor Dianteiro", "Cofap", Decimal("210.00"), Decimal("420.00")),
    ("Amortecedor Traseiro", "Monroe", Decimal("150.00"), Decimal("310.00")),
    ("Kit Batente e Coifa do Amortecedor", "Axios", Decimal("48.00"), Decimal("105.00")),
    ("Bieleta da Barra Estabilizadora", "Nakata", Decimal("38.00"), Decimal("85.00")),
    ("Pivô de Suspensão", "Nakata", Decimal("52.00"), Decimal("115.00")),
    ("Terminal de Direção", "Viemar", Decimal("45.00"), Decimal("98.00")),
    ("Kit de Embreagem (Platô, Disco e Rolamento)", "Luk", Decimal("380.00"), Decimal("750.00")),
    ("Junta Homocinética", "Spicer", Decimal("120.00"), Decimal("250.00")),
    ("Rolamento de Roda Dianteira", "SKF", Decimal("70.00"), Decimal("150.00")),
    ("Bateria 60Ah Livre de Manutenção", "Moura", Decimal("290.00"), Decimal("520.00")),
    ("Sonda Lambda (Sensor de Oxigênio)", "Bosch", Decimal("165.00"), Decimal("340.00")),
    ("Bomba de Combustível Elétrica", "Bosch", Decimal("130.00"), Decimal("270.00")),
]

# (nome, categoria, custo, venda, terceirizado, custo_terceirizado, comissao_especifica)
SERVICE_CATALOG = [
    ("Troca de óleo e filtro", "Revisão", Decimal("30.00"), Decimal("120.00"), False, Decimal("0.00"), None),
    ("Revisão preventiva completa", "Revisão", Decimal("80.00"), Decimal("350.00"), False, Decimal("0.00"), Decimal("12.00")),
    ("Troca de pastilhas e discos de freio", "Freios", Decimal("60.00"), Decimal("240.00"), False, Decimal("0.00"), None),
    ("Sangria e troca de fluido de freio", "Freios", Decimal("25.00"), Decimal("110.00"), False, Decimal("0.00"), None),
    ("Troca de amortecedores e batentes", "Suspensão", Decimal("90.00"), Decimal("380.00"), False, Decimal("0.00"), None),
    ("Alinhamento 3D e balanceamento", "Alinhamento", Decimal("40.00"), Decimal("150.00"), False, Decimal("0.00"), Decimal("8.00")),
    ("Diagnóstico computadorizado (Scanner)", "Elétrica", Decimal("35.00"), Decimal("160.00"), False, Decimal("0.00"), None),
    ("Manutenção de alternador e partida", "Elétrica", Decimal("70.00"), Decimal("290.00"), False, Decimal("0.00"), None),
    ("Troca de correia dentada e tensor", "Motor", Decimal("110.00"), Decimal("420.00"), False, Decimal("0.00"), Decimal("15.00")),
    ("Retífica de cabeçote (terceirizado)", "Motor", Decimal("650.00"), Decimal("1150.00"), True, Decimal("650.00"), Decimal("5.00")),
    ("Recarga e higienização de ar-condicionado", "Ar-Condicionado", Decimal("95.00"), Decimal("260.00"), True, Decimal("95.00"), None),
    ("Reparo de caixa de direção (terceirizado)", "Suspensão", Decimal("480.00"), Decimal("890.00"), True, Decimal("480.00"), Decimal("5.00")),
]

SERVICE_ORDER_DESCRIPTIONS = [
    ("Revisão preventiva e troca de óleo", Decimal("140.00")),
    ("Alinhamento 3D e balanceamento das 4 rodas", Decimal("120.00")),
    ("Verificação do sistema elétrico e teste de bateria", Decimal("250.00")),
    ("Troca de amortecedores dianteiros e kit batente", Decimal("850.00")),
    ("Retífica de cabeçote e substituição de juntas", Decimal("1500.00")),
    ("Substituição de pastilhas e discos de freio", Decimal("420.00")),
    ("Limpeza de bicos injetores e corpo de borboleta", Decimal("180.00")),
    ("Troca completa do kit de embreagem", Decimal("950.00")),
    ("Diagnóstico computadorizado da injeção eletrônica", Decimal("150.00")),
    ("Revisão de 50.000 km completa", Decimal("600.00")),
    ("Troca de correia dentada e tensor", Decimal("580.00")),
    ("Higienização e recarga de gás do ar-condicionado", Decimal("220.00")),
    ("Substituição de bomba d'água e limpeza do arrefecimento", Decimal("390.00")),
    ("Troca de velas e cabos de ignição", Decimal("280.00")),
    ("Reparo na caixa de direção hidráulica", Decimal("1100.00")),
    ("Troca de fluido de freio com sangria eletrônica", Decimal("130.00")),
    ("Substituição de bandejas, buchas e pivôs da suspensão", Decimal("490.00")),
    ("Troca de silencioso traseiro do escapamento", Decimal("320.00")),
    ("Troca de rolamento de roda dianteira", Decimal("260.00")),
    ("Manutenção no alternador e troca da correia poli-V", Decimal("440.00")),
]

STATUS_CYCLE = [
    ServiceOrder.Status.OPEN,
    ServiceOrder.Status.IN_PROGRESS,
    ServiceOrder.Status.WAITING_PARTS,
    ServiceOrder.Status.WAITING_CLIENT,
    ServiceOrder.Status.DONE,
    ServiceOrder.Status.CANCELLED,
]

BUDGET_REJECTION_REASONS = [
    "Preço acima do esperado",
    "Cliente adiou o serviço",
    "Prazo de entrega de peças",
    "Fechou na concorrência",
]


def _make_plate(index: int) -> str:
    """Gera uma placa Mercosul única e válida (formato ABC1D23) para index >= 0."""
    l1 = chr(ord("A") + (index // 2600) % 26)
    l2 = chr(ord("A") + (index // 100) % 26)
    l3 = chr(ord("A") + (index // 10) % 26)
    d1 = index % 10
    l4 = chr(ord("A") + (index % 26))
    d23 = (index * 7) % 100
    return f"{l1}{l2}{l3}{d1}{l4}{d23:02d}"


class Command(BaseCommand):
    help = "Cria uma oficina de demonstração populada com dados operacionais, vendas, financeiro e relatórios."

    def add_arguments(self, parser):
        parser.add_argument("--email", default="admin@demo.com")
        parser.add_argument("--password", default="senhaForte123")
        parser.add_argument("--count", type=int, default=300)

    def handle(self, *args, **options):
        total = options["count"]
        now = timezone.now()
        today = timezone.localdate()

        workshop, _ = Workshop.objects.get_or_create(
            name="Oficina Demonstração",
            defaults={"cnpj": "00.000.000/0001-91", "email": "contato@demo.com"},
        )

        demo_users_spec = [
            (options["email"], "Admin Demonstração", Role.ADMIN),
            ("gerente@demo.com", "Gerente Demonstração", Role.MANAGER),
            ("mecanico@demo.com", "Mecânico Demonstração", Role.MECHANIC),
            ("atendente@demo.com", "Atendente Demonstração", Role.ATTENDANT),
        ]

        demo_users = {}
        for email, full_name, role in demo_users_spec:
            u, created = User.objects.get_or_create(
                email=email,
                defaults={
                    "full_name": full_name,
                    "role": role,
                    "workshop": workshop,
                },
            )
            if created:
                u.set_password(options["password"])
                u.save(update_fields=["password"])
            elif u.role != role or u.workshop_id != workshop.id:
                u.role = role
                u.workshop = workshop
                u.save(update_fields=["role", "workshop"])
            demo_users[role] = u

        user = demo_users[Role.ADMIN]
        attendant = demo_users[Role.ATTENDANT]

        # 1. Funcionários (com comissão padrão e salário base)
        employees = []
        for i in range(total):
            first = FIRST_NAMES[i % len(FIRST_NAMES)]
            role_suffix = EMPLOYEE_ROLES[i % len(EMPLOYEE_ROLES)]
            name = f"{first} {role_suffix} {i + 1}"
            cpf = f"{11122230001 + i:011d}"
            phone = f"+556298{1000000 + i:07d}"
            email = f"funcionario{i + 1}@demo.com"
            commission = Decimal(str(8 + (i % 5) * 2))  # 8%, 10%, 12%, 14%, 16%
            salary = Decimal(str(2600 + (i % 6) * 400)) if i < 6 else Decimal("0.00")

            emp, created = Employee.objects.get_or_create(
                workshop=workshop,
                document_cpf=cpf,
                defaults={
                    "name": name,
                    "phone": phone,
                    "email": email,
                    "commission_percentage": commission,
                    "base_salary": salary,
                },
            )
            if not created and i < 10 and emp.commission_percentage == 0:
                emp.commission_percentage = commission
                emp.base_salary = salary
                emp.save(update_fields=["commission_percentage", "base_salary"])
            employees.append(emp)

        # 2. Clientes (parte cadastrada antes do mês atual para diferenciar novos vs antigos)
        clients = []
        for i in range(total):
            first = FIRST_NAMES[(i * 3) % len(FIRST_NAMES)]
            last = LAST_NAMES[(i * 7) % len(LAST_NAMES)]
            name = f"{first} {last} {i + 1}"
            doc = f"{12345670001 + i:011d}"
            phone = f"+556299{1000000 + i:07d}"
            email = f"cliente{i + 1}@teste.com"

            client, created = Client.objects.get_or_create(
                workshop=workshop,
                document=doc,
                defaults={
                    "name": name,
                    "phone": phone,
                    "email": email,
                },
            )
            if created and i >= 20:
                Client.objects.filter(pk=client.pk).update(created_at=now - timedelta(days=45))
            clients.append(client)

        # 3. Veículos
        vehicles = []
        for i in range(total):
            brand, model = VEHICLE_CATALOG[i % len(VEHICLE_CATALOG)]
            color = VEHICLE_COLORS[i % len(VEHICLE_COLORS)]
            year = 2015 + (i % 10)
            plate = "BRA2E19" if i == 0 else _make_plate(i)

            vehicle, created = Vehicle.objects.get_or_create(
                workshop=workshop,
                license_plate=plate,
                defaults={
                    "owner": clients[i],
                    "brand": brand,
                    "model": model,
                    "year": year,
                    "color": color,
                    "mileage": Decimal(str(15000 + (i * 1250))),
                },
            )
            if created and i >= 15:
                Vehicle.objects.filter(pk=vehicle.pk).update(created_at=now - timedelta(days=45))
            vehicles.append(vehicle)

        # 4. Produtos
        products = []
        for i in range(total):
            base_name, brand, cost_price, sale_price = PRODUCT_BASES[i % len(PRODUCT_BASES)]
            batch_num = (i // len(PRODUCT_BASES)) + 1
            name = f"{base_name} #{batch_num}" if batch_num > 1 else base_name
            ref_code = f"REF-{i + 1:04d}"
            barcode = f"7891000{i + 1:06d}"
            stock_qty = (i * 3) % 40
            min_stock = 5

            prod, _ = Product.objects.get_or_create(
                workshop=workshop,
                reference_code=ref_code,
                defaults={
                    "name": name,
                    "barcode": barcode,
                    "brand": brand,
                    "supplier": f"Distribuidora AutoPeças {(i % 5) + 1}",
                    "cost_price": cost_price,
                    "sale_price": sale_price,
                    "stock_quantity": stock_qty,
                    "min_stock_quantity": min_stock,
                    "location": f"Corredor {chr(ord('A') + (i % 6))}, Prateleira {(i % 10) + 1}",
                },
            )
            products.append(prod)

        # 5. Catálogo de Serviços (categorias, terceirizados e comissões)
        services = []
        for idx, (s_name, cat, cost, sale, is_out, out_cost, comm_pct) in enumerate(SERVICE_CATALOG):
            srv, created = Service.objects.get_or_create(
                workshop=workshop,
                name=s_name,
                defaults={
                    "category": cat,
                    "employee": employees[idx % 6],
                    "cost_price": cost,
                    "sale_price": sale,
                    "is_outsourced": is_out,
                    "outsourced_cost": out_cost,
                    "commission_percentage": comm_pct,
                },
            )
            if not created and not srv.category:
                srv.category = cat
                srv.is_outsourced = is_out
                srv.outsourced_cost = out_cost
                srv.commission_percentage = comm_pct
                srv.save(update_fields=["category", "is_outsourced", "outsourced_cost", "commission_percentage"])
            services.append(srv)

        # 6. Maquininhas, Taxas e Contas PIX
        machine_stone, _ = PaymentMachine.objects.get_or_create(
            workshop=workshop,
            name="Stone Balcão",
            defaults={"acquirer": "Stone", "is_default": True},
        )
        machine_pagbank, _ = PaymentMachine.objects.get_or_create(
            workshop=workshop,
            name="PagBank Oficina",
            defaults={"acquirer": "PagSeguro", "is_default": False},
        )

        fee_specs = [
            (machine_stone, PaymentMachineFee.FeeMethod.DEBIT, 1, Decimal("1.49")),
            (machine_stone, PaymentMachineFee.FeeMethod.CREDIT, 1, Decimal("2.99")),
            (machine_stone, PaymentMachineFee.FeeMethod.CREDIT, 2, Decimal("4.50")),
            (machine_stone, PaymentMachineFee.FeeMethod.CREDIT, 3, Decimal("5.80")),
            (machine_stone, PaymentMachineFee.FeeMethod.PIX, 1, Decimal("0.99")),
            (machine_pagbank, PaymentMachineFee.FeeMethod.DEBIT, 1, Decimal("1.99")),
            (machine_pagbank, PaymentMachineFee.FeeMethod.CREDIT, 1, Decimal("3.19")),
            (machine_pagbank, PaymentMachineFee.FeeMethod.CREDIT, 2, Decimal("4.99")),
        ]
        for machine, f_method, inst, pct in fee_specs:
            PaymentMachineFee.objects.get_or_create(
                machine=machine,
                method=f_method,
                installments=inst,
                defaults={"fee_percentage": pct, "fee_fixed": Decimal("0.00")},
            )

        pix_inter, _ = PixAccount.objects.get_or_create(
            workshop=workshop,
            name="Banco Inter PJ",
            defaults={
                "bank_name": "Banco Inter",
                "key_type": PixAccount.KeyType.CNPJ,
                "pix_key": "00.000.000/0001-91",
                "holder_name": "Oficina Demonstração LTDA",
                "is_default": True,
            },
        )
        pix_sicredi, _ = PixAccount.objects.get_or_create(
            workshop=workshop,
            name="Sicredi Principal",
            defaults={
                "bank_name": "Sicredi",
                "key_type": PixAccount.KeyType.EMAIL,
                "pix_key": "financeiro@demo.com",
                "holder_name": "Oficina Demonstração LTDA",
                "is_default": False,
            },
        )

        # 7. Ordens de Serviço base
        existing_os_count = ServiceOrder.objects.filter(workshop=workshop).count()
        for i in range(existing_os_count, total):
            desc, price = SERVICE_ORDER_DESCRIPTIONS[i % len(SERVICE_ORDER_DESCRIPTIONS)]
            status = STATUS_CYCLE[i % len(STATUS_CYCLE)]
            # Reutiliza veículos 0..9 em algumas OS para gerar veículos de retorno
            veh_idx = i % 10 if i < 20 else i
            cli = vehicles[veh_idx].owner

            ServiceOrder.objects.create(
                workshop=workshop,
                client=cli,
                vehicle=vehicles[veh_idx],
                created_by=user,
                description=f"{desc} (OS Demo #{i + 1})",
                status=status,
                total_price=price,
                odometer=15000 + (i * 1250),
            )

        # 8. Enriquecer OS recentes com serviços, produtos, tempo de fechamento e pagamentos
        if not Payment.objects.filter(workshop=workshop, service_order__isnull=False).exists():
            recent_orders = list(
                ServiceOrder.objects.filter(workshop=workshop).order_by("number")[:24]
            )
            machines = [machine_stone, machine_pagbank]
            pix_accounts = [pix_inter, pix_sicredi]
            payment_patterns = [
                (PaymentMethod.PIX, False, 1),
                (PaymentMethod.CREDIT, True, 2),
                (PaymentMethod.DEBIT, True, 1),
                (PaymentMethod.CASH, False, 1),
                (PaymentMethod.CREDIT, True, 3),
                (PaymentMethod.TRANSFER, False, 1),
            ]

            for idx, order in enumerate(recent_orders):
                srv = services[idx % len(services)]
                prod = products[idx % 12]
                mech = employees[idx % 6]

                if not order.services.exists():
                    ServiceOrderService.objects.create(
                        service_order=order,
                        service=srv,
                        mechanic=mech,
                        price=srv.sale_price,
                        discount=Decimal("10.00") if idx % 4 == 0 else Decimal("0.00"),
                    )
                if not order.products.exists():
                    ServiceOrderProduct.objects.create(
                        service_order=order,
                        product=prod,
                        seller=attendant,
                        quantity=1 + (idx % 3),
                        price=prod.sale_price,
                        discount=Decimal("5.00") if idx % 5 == 0 else Decimal("0.00"),
                    )

                order_discount = Decimal("15.00") if idx % 3 == 0 else Decimal("0.00")
                order.discount = order_discount
                order.total_price = order.calculate_total()

                days_ago = idx % max(1, min(today.day, 15))
                opened_dt = now - timedelta(days=days_ago, hours=4 + (idx % 18))
                closed_dt = opened_dt + timedelta(hours=3 + (idx % 20)) if order.status == ServiceOrder.Status.DONE else None

                order.save(update_fields=["discount", "total_price"])
                ServiceOrder.objects.filter(pk=order.pk).update(
                    created_at=opened_dt,
                    opened_at=opened_dt,
                    closed_at=closed_dt,
                )

                if order.status != ServiceOrder.Status.CANCELLED and order.total_price > 0:
                    method, use_machine, inst = payment_patterns[idx % len(payment_patterns)]
                    payment = Payment.objects.create(
                        workshop=workshop,
                        service_order=order,
                        method=method,
                        machine=machines[idx % len(machines)] if use_machine else None,
                        pix_account=pix_accounts[idx % len(pix_accounts)] if method == PaymentMethod.PIX else None,
                        installments=inst if method == PaymentMethod.CREDIT else 1,
                        amount=order.total_price,
                        created_by=attendant,
                    )
                    Payment.objects.filter(pk=payment.pk).update(paid_at=closed_dt or opened_dt)

        # 9. Vendas diretas de balcão (Sale + SaleProduct + Payment)
        if not Sale.objects.filter(workshop=workshop).exists():
            sale_methods = [
                (PaymentMethod.PIX, None, pix_inter, 1),
                (PaymentMethod.DEBIT, machine_stone, None, 1),
                (PaymentMethod.CREDIT, machine_pagbank, None, 2),
                (PaymentMethod.CASH, None, None, 1),
                (PaymentMethod.PIX, None, pix_sicredi, 1),
            ]
            for idx in range(12):
                sale_status = (
                    Sale.Status.DONE if idx < 9
                    else (Sale.Status.OPEN if idx < 11 else Sale.Status.CANCELLED)
                )
                sale = Sale.objects.create(
                    workshop=workshop,
                    client=clients[idx],
                    seller=attendant if idx % 2 == 0 else user,
                    created_by=attendant,
                    status=sale_status,
                    discount=Decimal("10.00") if idx % 4 == 0 else Decimal("0.00"),
                )
                p1 = products[idx % 15]
                p2 = products[(idx + 5) % 15]
                SaleProduct.objects.create(
                    sale=sale, product=p1, quantity=1 + (idx % 2), price=p1.sale_price, discount=Decimal("0.00")
                )
                if p2.id != p1.id:
                    SaleProduct.objects.create(
                        sale=sale, product=p2, quantity=1, price=p2.sale_price, discount=Decimal("0.00")
                    )

                sale.total_price = sale.calculate_total()
                sale.save(update_fields=["total_price"])

                days_ago = idx % max(1, min(today.day, 12))
                sale_dt = now - timedelta(days=days_ago, hours=2)
                Sale.objects.filter(pk=sale.pk).update(
                    created_at=sale_dt,
                    opened_at=sale_dt,
                    closed_at=sale_dt if sale_status in Sale.CLOSED_STATUSES else None,
                )

                if sale_status == Sale.Status.DONE and sale.total_price > 0:
                    m, mach, pix_acc, inst = sale_methods[idx % len(sale_methods)]
                    p = Payment.objects.create(
                        workshop=workshop,
                        sale=sale,
                        method=m,
                        machine=mach,
                        pix_account=pix_acc,
                        installments=inst,
                        amount=sale.total_price,
                        created_by=attendant,
                    )
                    Payment.objects.filter(pk=p.pk).update(paid_at=sale_dt)

        # 10. Orçamentos persistidos (Aprovados, Recusados com motivo e Pendentes)
        if not Budget.objects.filter(workshop=workshop).exists():
            for idx in range(18):
                if idx < 8:
                    b_status = Budget.Status.APPROVED
                    reason = None
                elif idx < 14:
                    b_status = Budget.Status.REJECTED
                    reason = BUDGET_REJECTION_REASONS[idx % len(BUDGET_REJECTION_REASONS)]
                else:
                    b_status = Budget.Status.PENDING
                    reason = None

                veh = vehicles[idx]
                budget = Budget.objects.create(
                    workshop=workshop,
                    client=veh.owner,
                    client_name=veh.owner.name,
                    vehicle=veh,
                    vehicle_label=f"{veh.brand} {veh.model} ({veh.license_plate})",
                    status=b_status,
                    rejection_reason=reason,
                    total_price=Decimal(str(250 + (idx * 95))),
                    decided_at=now - timedelta(days=idx % 10) if b_status != Budget.Status.PENDING else None,
                    created_by=attendant,
                )
                days_ago = idx % max(1, min(today.day, 14))
                Budget.objects.filter(pk=budget.pk).update(created_at=now - timedelta(days=days_ago))

        # 11. Contas a Pagar e Receber (FinancialEntry) — para Regime de Caixa e DRE
        if not FinancialEntry.objects.filter(workshop=workshop).exists():
            entries_spec = [
                # Pagas no mês (entram no Regime de Caixa e DRE)
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.PAYROLL, FinancialEntry.Status.PAID,
                 "Folha de pagamento da equipe", "Equipe Oficina", Decimal("4200.00"), today, now - timedelta(days=2), PaymentMethod.TRANSFER),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.PARTS, FinancialEntry.Status.PAID,
                 "Compra de filtros e óleos — reposição", "Distribuidora AutoPeças 1", Decimal("1450.00"), today, now - timedelta(days=3), PaymentMethod.PIX),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.FIXED_EXPENSE, FinancialEntry.Status.PAID,
                 "Aluguel do galpão da oficina", "Imobiliária Central", Decimal("2200.00"), None, now - timedelta(days=4), PaymentMethod.TRANSFER),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.FIXED_EXPENSE, FinancialEntry.Status.PAID,
                 "Energia elétrica e água", "Concessionária Local", Decimal("480.00"), None, now - timedelta(days=1), PaymentMethod.PIX),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.TAXES, FinancialEntry.Status.PAID,
                 "Guia DAS — Simples Nacional", "Receita Federal", Decimal("690.00"), today, now - timedelta(days=2), PaymentMethod.PIX),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.OUTSOURCED_SERVICE, FinancialEntry.Status.PAID,
                 "Serviço externo de retífica de cabeçote", "Retífica Master", Decimal("650.00"), today, now - timedelta(days=1), PaymentMethod.PIX),
                (FinancialEntry.EntryType.RECEIVABLE, FinancialEntry.Category.SALES_RECEIVABLE, FinancialEntry.Status.PAID,
                 "Faturamento mensal convênio Frota Express", "Frota Express LTDA", Decimal("2800.00"), today, now - timedelta(days=1), PaymentMethod.TRANSFER),
                # Pendentes futuras / fixas
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.PARTS, FinancialEntry.Status.PENDING,
                 "Boleto Distribuidora AutoPeças 2", "Distribuidora AutoPeças 2", Decimal("980.00"), today + timedelta(days=7), None, None),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.FIXED_EXPENSE, FinancialEntry.Status.PENDING,
                 "Internet e sistema de gestão", "Provedor Fibra", Decimal("230.00"), None, None, None),
                (FinancialEntry.EntryType.RECEIVABLE, FinancialEntry.Category.SALES_RECEIVABLE, FinancialEntry.Status.PENDING,
                 "Parcela frota comercial — Transportadora Sul", "Transportadora Sul", Decimal("1650.00"), today + timedelta(days=5), None, None),
                # Vencidas (para testar alertas)
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.PARTS, FinancialEntry.Status.PENDING,
                 "Reposição de pastilhas e discos (vencido)", "Distribuidora AutoPeças 3", Decimal("620.00"), today - timedelta(days=3), None, None),
                (FinancialEntry.EntryType.PAYABLE, FinancialEntry.Category.OTHER, FinancialEntry.Status.PENDING,
                 "Manutenção compressor de ar (vencido)", "TecAr Compressores", Decimal("340.00"), today - timedelta(days=2), None, None),
            ]
            for e_type, cat, st, desc, party, amt, due, paid, pm in entries_spec:
                is_rec = cat == FinancialEntry.Category.FIXED_EXPENSE
                entry = FinancialEntry.objects.create(
                    workshop=workshop,
                    entry_type=e_type,
                    category=cat,
                    status=FinancialEntry.Status.PENDING if is_rec else st,
                    description=desc,
                    counterparty=party,
                    amount=amt,
                    is_recurring=is_rec,
                    due_date=due,
                    paid_at=None if is_rec else paid,
                    payment_method=pm,
                    pix_account=pix_inter if pm == PaymentMethod.PIX else None,
                    created_by=user,
                )
                if is_rec and st == FinancialEntry.Status.PAID and paid is not None:
                    FinancialEntryPayment.objects.create(
                        entry=entry,
                        reference_month=today.replace(day=1),
                        amount=amt,
                        paid_at=paid,
                        payment_method=pm,
                        pix_account=pix_inter if pm == PaymentMethod.PIX else None,
                        paid_by=user,
                    )
                elif not is_rec and paid is not None:
                    FinancialEntry.objects.filter(pk=entry.pk).update(paid_at=paid)

        credentials_summary = ", ".join(
            f"{role.label}: {email}" for email, _, role in demo_users_spec
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Oficina de demonstração populada (count={total}) com dados de OS, Vendas, Orçamentos, "
                f"Pagamentos (maquininhas/PIX), Contas a Pagar/Receber e Relatórios. "
                f"Usuários ({credentials_summary}) | Senha: {options['password']}"
            )
        )
