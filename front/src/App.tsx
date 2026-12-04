import { lazy, Suspense } from "react";
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { FinanceLayout } from "@/components/layout/FinanceLayout";

const Login = lazy(() => import("@/pages/Login"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const ClientsPage = lazy(() => import("@/pages/Clients"));
const VehiclesPage = lazy(() => import("@/pages/Vehicles"));
const ProductsPage = lazy(() => import("@/pages/Products"));
const EmployeesPage = lazy(() => import("@/pages/Employees"));
const ServicesPage = lazy(() => import("@/pages/Services"));
const ServiceOrdersPage = lazy(() => import("@/pages/ServiceOrders"));
const ServiceOrderDetailPage = lazy(() => import("@/pages/ServiceOrderDetail"));
const ServiceOrderPrintPage = lazy(() => import("@/pages/ServiceOrderPrint"));
const SalesPage = lazy(() => import("@/pages/Sales"));
const SaleDetailPage = lazy(() => import("@/pages/SaleDetail"));
const BudgetPage = lazy(() => import("@/pages/Budget"));
const StockPage = lazy(() => import("@/pages/Stock"));
const AgendaPage = lazy(() => import("@/pages/Agenda"));
const FinanceDrePage = lazy(() => import("@/pages/finance/FinanceDre"));
const FinanceCashPage = lazy(() => import("@/pages/finance/FinanceCash"));
const FinanceEntriesPage = lazy(() => import("@/pages/finance/FinanceEntries"));
const FinanceCashFlowPage = lazy(() => import("@/pages/finance/FinanceCashFlow"));
const FinanceFiscalDocumentsPage = lazy(() => import("@/pages/finance/FinanceFiscalDocuments"));
const ReportServiceOrdersPage = lazy(() => import("@/pages/finance/ReportServiceOrders"));
const ReportBudgetsPage = lazy(() => import("@/pages/finance/ReportBudgets"));
const ReportClientsVehiclesPage = lazy(() => import("@/pages/finance/ReportClientsVehicles"));
const ReportServicesPage = lazy(() => import("@/pages/finance/ReportServices"));
const ReportProductsPage = lazy(() => import("@/pages/finance/ReportProducts"));
const UsersPage = lazy(() => import("@/pages/Users"));
const SettingsPage = lazy(() => import("@/pages/Settings"));
const RecoverPasswordPage = lazy(() => import("@/pages/RecoverPassword"));
const LandingPage = lazy(() => import("@/pages/LandingPage"));

function PageFallback() {
  return (
    <div className="flex h-full min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
      Carregando...
    </div>
  );
}

function RootRoute() {
  const { accessToken, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#08090c]">
        <div className="text-zinc-400">Carregando...</div>
      </div>
    );
  }

  if (accessToken) {
    return <Navigate to="/dashboard" replace />;
  }

  return <LandingPage />;
}

const Router = typeof window !== "undefined" && window.location.protocol === "file:" ? HashRouter : BrowserRouter;

function App() {
  return (
    <Router>
      <AuthProvider>
        <Toaster richColors position="top-right" />
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<RootRoute />} />
            <Route path="/landing" element={<LandingPage />} />
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route
                path="/clientes"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER", "ATTENDANT"]}>
                    <ClientsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/veiculos" element={<VehiclesPage />} />
              <Route path="/produtos" element={<ProductsPage />} />
              <Route path="/servicos" element={<ServicesPage />} />
              <Route
                path="/funcionarios"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <Navigate to="/financeiro/funcionarios" replace />
                  </ProtectedRoute>
                }
              />
              <Route path="/os" element={<ServiceOrdersPage />} />
              <Route path="/os/:id" element={<ServiceOrderDetailPage />} />
              <Route
                path="/vendas"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER", "ATTENDANT"]}>
                    <SalesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vendas/:id"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER", "ATTENDANT"]}>
                    <SaleDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orcamento"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER", "ATTENDANT"]}>
                    <BudgetPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estoque"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <StockPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/agenda" element={<AgendaPage />} />
              <Route
                path="/caixa"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <Navigate to="/financeiro/caixa" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/relatorios"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <Navigate to="/financeiro" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/usuarios"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <Navigate to="/financeiro/usuarios" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes"
                element={
                  <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                    <Navigate to="/financeiro/configuracoes" replace />
                  </ProtectedRoute>
                }
              />
            </Route>
            <Route
              path="/financeiro"
              element={
                <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                  <FinanceLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<FinanceDrePage />} />
              <Route path="caixa" element={<FinanceCashPage />} />
              <Route path="contas" element={<FinanceEntriesPage />} />
              <Route path="fluxo-caixa" element={<FinanceCashFlowPage />} />
              <Route path="notas-fiscais" element={<FinanceFiscalDocumentsPage />} />
              <Route path="relatorios/os" element={<ReportServiceOrdersPage />} />
              <Route path="relatorios/orcamentos" element={<ReportBudgetsPage />} />
              <Route path="relatorios/clientes-veiculos" element={<ReportClientsVehiclesPage />} />
              <Route path="relatorios/servicos" element={<ReportServicesPage />} />
              <Route path="relatorios/produtos" element={<ReportProductsPage />} />
              <Route path="funcionarios" element={<EmployeesPage />} />
              <Route path="usuarios" element={<UsersPage />} />
              <Route path="configuracoes" element={<SettingsPage />} />
            </Route>
            <Route path="/recuperar-senha" element={<RecoverPasswordPage />} />
            <Route
              path="/os/:id/imprimir"
              element={
                <ProtectedRoute>
                  <ServiceOrderPrintPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </Router>
  );
}

export default App;
