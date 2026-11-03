import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import ClientsPage from "@/pages/Clients";
import VehiclesPage from "@/pages/Vehicles";
import ProductsPage from "@/pages/Products";
import EmployeesPage from "@/pages/Employees";
import ServicesPage from "@/pages/Services";
import ServiceOrdersPage from "@/pages/ServiceOrders";
import ServiceOrderDetailPage from "@/pages/ServiceOrderDetail";
import ServiceOrderPrintPage from "@/pages/ServiceOrderPrint";
import BudgetPage from "@/pages/Budget";
import StockPage from "@/pages/Stock";
import AgendaPage from "@/pages/Agenda";
import CashRegisterPage from "@/pages/CashRegister";
import ReportsPage from "@/pages/Reports";
import UsersPage from "@/pages/Users";
import SettingsPage from "@/pages/Settings";
import RecoverPasswordPage from "@/pages/RecoverPassword";
import LandingPage from "@/pages/LandingPage";
import { useAuth } from "@/contexts/AuthContext";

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

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster richColors position="top-right" />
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
                  <EmployeesPage />
                </ProtectedRoute>
              }
            />
            <Route path="/os" element={<ServiceOrdersPage />} />
            <Route path="/os/:id" element={<ServiceOrderDetailPage />} />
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
                <ProtectedRoute roles={["ADMIN", "MANAGER", "ATTENDANT"]}>
                  <CashRegisterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/relatorios"
              element={
                <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/usuarios"
              element={
                <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes"
              element={
                <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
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
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
