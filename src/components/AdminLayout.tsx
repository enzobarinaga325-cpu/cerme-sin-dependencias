import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate, Link } from "react-router-dom";
import { Bell, LogOut } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { money } from "@/lib/format";
import { type Order } from "@/lib/types";
import { Spinner } from "./ui";

const NAV = [
  { to: "/admin", label: "Panel", end: true },
  { to: "/admin/pedidos", label: "Pedidos" },
  { to: "/admin/venta-local", label: "Venta local" },
  { to: "/admin/productos", label: "Productos" },
  { to: "/admin/configuracion", label: "Configuración" },
];

function playBeep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  } catch {
    // el audio es un extra, no debe romper nada si el navegador lo bloquea
  }
}

export function AdminLayout() {
  const { session, isAdmin, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [unseenCount, setUnseenCount] = useState(0);

  // Navegar primero (fuera de /admin) y recién después cerrar sesión: si se hace al
  // revés, el guard de arriba ("!session → /admin/login") reacciona al cambio de sesión
  // antes de que termine de correr el navigate("/"), y la última navegación en ganar
  // es la del login en vez de la tienda.
  function logout() {
    navigate("/");
    signOut();
  }

  useEffect(() => {
    if (!isAdmin) return;
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    const channel = supabase
      .channel("admin-orders")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const order = payload.new as Order;
        setUnseenCount((n) => n + 1);
        const msg = `🛍️ Nuevo pedido de ${order.customer_name} — ${money(Number(order.total || 0))}`;
        playBeep();
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification("Cerme Delivery", { body: msg });
          } catch {
            // best-effort
          }
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [isAdmin]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-night">
        <Spinner />
      </div>
    );
  }

  if (!session) return <Navigate to="/admin/login" replace />;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-night px-5 text-center text-frost">
        <h1 className="font-display text-2xl">SIN PERMISOS</h1>
        <p className="text-sm text-muted-foreground">Esta cuenta no es admin. Pedile a un administrador que te asigne el rol.</p>
        <button onClick={logout} className="mt-2 rounded-lg bg-night2 px-4 py-2 text-sm">
          Salir
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-night text-frost">
      <header className="border-b border-border bg-night2">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <span className="font-display text-lg text-ice">PANEL ADMIN</span>
          <div className="flex items-center gap-2">
            <Link
              to="/admin/pedidos"
              onClick={() => setUnseenCount(0)}
              aria-label="Nuevos pedidos"
              className="relative flex items-center gap-1.5 rounded-lg bg-night px-3 py-2 text-sm hover:bg-night/70"
            >
              <Bell className="h-4 w-4" />
              {unseenCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-copper px-1 text-[10px] font-bold text-white">
                  {unseenCount}
                </span>
              )}
            </Link>
            <button onClick={logout} className="flex items-center gap-1.5 rounded-lg bg-night px-3 py-2 text-sm hover:bg-night/70">
              <LogOut className="h-4 w-4" /> Salir
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-5 pb-2 text-sm">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 ${isActive ? "bg-lime font-bold text-ink" : "text-muted-foreground hover:bg-night"}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-6">
        <Outlet />
      </main>
    </div>
  );
}
