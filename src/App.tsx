import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/AuthContext";
import { Store } from "@/pages/public/Store";
import { Spinner } from "@/components/ui";

// El panel admin se separa en su propio bundle: un cliente que solo entra a
// comprar no necesita descargar todo el código de gestión de productos/pedidos.
const AdminLayout = lazy(() => import("@/components/AdminLayout").then((m) => ({ default: m.AdminLayout })));
const Login = lazy(() => import("@/pages/admin/Login").then((m) => ({ default: m.Login })));
const Dashboard = lazy(() => import("@/pages/admin/Dashboard").then((m) => ({ default: m.Dashboard })));
const Orders = lazy(() => import("@/pages/admin/Orders").then((m) => ({ default: m.Orders })));
const LocalSale = lazy(() => import("@/pages/admin/LocalSale").then((m) => ({ default: m.LocalSale })));
const Products = lazy(() => import("@/pages/admin/Products").then((m) => ({ default: m.Products })));
const SettingsPage = lazy(() => import("@/pages/admin/SettingsPage").then((m) => ({ default: m.SettingsPage })));

function AdminFallback() {
  return (
    <div className="flex h-screen items-center justify-center bg-night">
      <Spinner />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster theme="dark" position="top-center" />
        <Routes>
          <Route path="/" element={<Store />} />
          <Route
            path="/admin/login"
            element={
              <Suspense fallback={<AdminFallback />}>
                <Login />
              </Suspense>
            }
          />
          <Route
            path="/admin"
            element={
              <Suspense fallback={<AdminFallback />}>
                <AdminLayout />
              </Suspense>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="pedidos" element={<Orders />} />
            <Route path="venta-local" element={<LocalSale />} />
            <Route path="productos" element={<Products />} />
            <Route path="configuracion" element={<SettingsPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
