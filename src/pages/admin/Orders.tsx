import { useEffect, useState } from "react";
import { Check, MessageCircle, Store as StoreIcon, Tag, Trash2, Truck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Order } from "@/lib/types";
import { Button, Card } from "@/components/ui";
import { money } from "@/lib/format";
import { orderConfirmationLink } from "@/lib/whatsapp";

export function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select("*").order("created_at", { ascending: false });
    setOrders((data as Order[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function completeOrder(order: Order) {
    if (!confirm(`¿Marcar el pedido de ${order.customer_name} como completado? Va a pasar al historial.`)) return;
    setError(null);
    const { error } = await supabase.from("orders").update({ status: "completado" }).eq("id", order.id);
    if (error) {
      setError(error.message);
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: "completado" } : o)));
  }

  async function deleteOrder(order: Order) {
    if (!confirm(`¿Borrar el pedido de ${order.customer_name}? Se repone el stock que descontó y no se puede deshacer.`)) return;
    setError(null);

    // Reponer el stock que descontó: directo si el ítem era un producto suelto, o vía sus
    // componentes si era una promo (las promos no tienen fila de stock propia).
    const { data: comps } = await supabase.from("promo_components").select("*");
    const compsByPromo: Record<string, { component_id: string; qty: number }[]> = {};
    for (const c of comps ?? []) (compsByPromo[c.promo_id] ??= []).push({ component_id: c.component_id, qty: c.qty });

    const toRestock: Record<string, number> = {};
    for (const item of order.items) {
      const promoComps = compsByPromo[item.id];
      if (promoComps) {
        for (const c of promoComps) toRestock[c.component_id] = (toRestock[c.component_id] || 0) + c.qty * item.qty;
      } else {
        toRestock[item.id] = (toRestock[item.id] || 0) + item.qty;
      }
    }

    const ids = Object.keys(toRestock);
    if (ids.length > 0) {
      const { data: prods } = await supabase.from("products").select("id, stock").in("id", ids);
      for (const p of prods ?? []) {
        await supabase.from("products").update({ stock: p.stock + toRestock[p.id] }).eq("id", p.id);
      }
    }

    const { error } = await supabase.from("orders").delete().eq("id", order.id);
    if (error) {
      setError(error.message);
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
  }

  const filtered = orders.filter((o) => (showHistory ? o.status === "completado" : o.status !== "completado"));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-lg text-ice">{showHistory ? "HISTORIAL DE PEDIDOS" : "PEDIDOS ACTIVOS"}</h1>
        <div className="flex gap-1 rounded-lg bg-night2 p-1 text-xs">
          <button
            onClick={() => setShowHistory(false)}
            className={`rounded-md px-3 py-1.5 ${!showHistory ? "bg-lime font-bold text-ink" : "text-muted-foreground"}`}
          >
            Activos
          </button>
          <button
            onClick={() => setShowHistory(true)}
            className={`rounded-md px-3 py-1.5 ${showHistory ? "bg-lime font-bold text-ink" : "text-muted-foreground"}`}
          >
            Ver historial
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-copper">{error}</p>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : filtered.length === 0 ? (
        <Card className="text-center text-sm text-muted-foreground">
          {showHistory ? "No hay pedidos archivados todavía." : "No hay pedidos activos."}
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.slice(0, 50).map((order) => (
            <Card key={order.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    {order.customer_name}
                    {order.channel === "local" ? (
                      <span className="flex items-center gap-0.5 text-xs text-copper">
                        <Tag className="h-3 w-3" /> venta local
                      </span>
                    ) : order.delivery ? (
                      <span className="flex items-center gap-0.5 text-xs text-ice">
                        <Truck className="h-3 w-3" /> envío
                      </span>
                    ) : (
                      <span className="flex items-center gap-0.5 text-xs text-ice">
                        <StoreIcon className="h-3 w-3" /> retira
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{order.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</div>
                  {order.address && <div className="text-xs text-muted-foreground">{order.address}</div>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {order.channel !== "local" && (
                      <>
                        <span className="font-mono text-xs">{order.phone}</span>
                        <a
                          href={orderConfirmationLink(order)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-[#25D366] px-2 py-1 text-[11px] font-bold text-white"
                        >
                          <MessageCircle className="h-3 w-3" /> WhatsApp
                        </a>
                      </>
                    )}
                    {!showHistory && (
                      <Button variant="primary" className="px-2 py-1 text-[11px]" onClick={() => completeOrder(order)}>
                        <Check className="h-3 w-3" /> Completado
                      </Button>
                    )}
                    <Button variant="danger" className="px-2 py-1 text-[11px]" onClick={() => deleteOrder(order)}>
                      <Trash2 className="h-3 w-3" /> Borrar
                    </Button>
                  </div>
                </div>
                <div className="font-display text-lg text-lime">{money(order.total)}</div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
