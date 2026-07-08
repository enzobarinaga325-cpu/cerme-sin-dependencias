import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, LineChart, Package, ShoppingBag, Store as StoreIcon, TrendingUp, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Order, Product } from "@/lib/types";
import { Card } from "@/components/ui";
import { money, formatDateShort } from "@/lib/format";

function StatCard({ icon: Icon, label, value, valueClass = "text-frost", hint }: { icon: typeof Package; label: string; value: string; valueClass?: string; hint?: string }) {
  return (
    <Card>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className={`font-display mt-1 text-2xl ${valueClass}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[10px] text-muted-foreground">{hint}</div>}
    </Card>
  );
}

export function Dashboard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from("products").select("*"),
      supabase.from("orders").select("*").order("created_at", { ascending: false }),
    ]).then(([p, o]) => {
      setProducts((p.data as Product[]) ?? []);
      setOrders((o.data as Order[]) ?? []);
      setLoading(false);
    });
  }, []);

  const outOfStock = products.filter((p) => p.stock === 0 && p.active);
  const lowStock = products.filter((p) => p.active && p.stock > 0 && p.stock <= (p.max_stock || 1) * 0.2);
  const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const totalCost = orders.reduce((sum, o) => sum + o.items.reduce((a, i) => a + Number(i.cost_price || 0) * i.qty, 0), 0);
  const totalProfit = totalRevenue - totalCost - orders.reduce((sum, o) => sum + Number(o.shipping || 0), 0);
  const onlineRevenue = orders.filter((o) => o.channel !== "local").reduce((sum, o) => sum + Number(o.total || 0), 0);
  const localRevenue = orders.filter((o) => o.channel === "local").reduce((sum, o) => sum + Number(o.total || 0), 0);

  const topProducts = useMemo(() => {
    const byRevenue: Record<string, number> = {};
    for (const o of orders) for (const i of o.items) byRevenue[i.name] = (byRevenue[i.name] || 0) + i.price * i.qty;
    return Object.entries(byRevenue)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [orders]);
  const maxTopRevenue = Math.max(1, ...topProducts.map(([, v]) => v));

  const salesByDay = useMemo(() => {
    const byDay: Record<string, number> = {};
    for (const o of orders) {
      const day = o.created_at.slice(0, 10);
      byDay[day] = (byDay[day] || 0) + Number(o.total || 0);
    }
    return Object.entries(byDay)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-10);
  }, [orders]);
  const maxDayRevenue = Math.max(1, ...salesByDay.map(([, v]) => v));

  if (loading) return <p className="text-sm text-muted-foreground">Cargando…</p>;

  return (
    <div className="flex flex-col gap-4">
      {(outOfStock.length > 0 || lowStock.length > 0) && (
        <div className="rounded-xl border border-copper bg-copper/10 p-4">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-copper">
            <AlertTriangle className="h-4 w-4" /> Atención al stock
          </div>
          {outOfStock.length > 0 && <p className="text-xs">Agotado: {outOfStock.map((p) => p.name).join(", ")}</p>}
          {lowStock.length > 0 && <p className="text-xs">Por agotarse: {lowStock.map((p) => `${p.name} (${p.stock})`).join(", ")}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <StatCard icon={TrendingUp} label="Ventas totales" value={money(totalRevenue)} valueClass="text-lime" />
        <StatCard
          icon={Wallet}
          label="Ganancia neta"
          value={money(totalProfit)}
          valueClass={totalProfit >= 0 ? "text-lime" : "text-copper"}
          hint={`Costo: ${money(totalCost)}`}
        />
        <StatCard icon={Package} label="Pedidos" value={String(orders.length)} />
        <StatCard icon={AlertTriangle} label="Agotados / bajos" value={`${outOfStock.length} / ${lowStock.length}`} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={ShoppingBag} label="Ventas online" value={money(onlineRevenue)} />
        <StatCard icon={StoreIcon} label="Ventas en el local" value={money(localRevenue)} />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-ice">
            <LineChart className="h-3.5 w-3.5" /> VENTAS ÚLTIMOS DÍAS
          </div>
          {salesByDay.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">Sin datos todavía</div>
          ) : (
            <div className="flex h-32 items-end gap-1.5">
              {salesByDay.map(([day, total]) => (
                <div key={day} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t bg-lime" style={{ height: `${(total / maxDayRevenue) * 100}%` }} />
                  <span className="font-mono text-[9px] text-muted-foreground">{formatDateShort(day)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-ice">
            <TrendingUp className="h-3.5 w-3.5" /> MÁS VENDIDOS
          </div>
          {topProducts.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">Sin datos todavía</div>
          ) : (
            <div className="space-y-2">
              {topProducts.map(([name, total]) => (
                <div key={name}>
                  <div className="mb-0.5 flex justify-between text-xs">
                    <span className="truncate">{name}</span>
                    <span className="font-mono">{money(total)}</span>
                  </div>
                  <div className="h-1.5 rounded bg-night">
                    <div className="h-full rounded bg-ice" style={{ width: `${(total / maxTopRevenue) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
