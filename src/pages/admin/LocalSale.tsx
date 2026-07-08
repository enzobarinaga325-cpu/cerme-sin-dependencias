import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, Loader2, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PROMOS_CATEGORY, type Product, type PromoComponent } from "@/lib/types";
import { promoEffectiveStock, reservedByCart, sortCategories } from "@/lib/promos";
import { money } from "@/lib/format";
import { Button, Card, Input } from "@/components/ui";

type CartMap = Record<string, number>;

export function LocalSale() {
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [promoComponents, setPromoComponents] = useState<PromoComponent[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<CartMap>({});
  const [customerName, setCustomerName] = useState("");
  const [placing, setPlacing] = useState(false);
  const [search, setSearch] = useState("");

  async function load() {
    const [{ data: prods }, { data: comps }] = await Promise.all([
      supabase.from("products").select("*").eq("active", true).order("category").order("name"),
      supabase.from("promo_components").select("*"),
    ]);
    setRawProducts((prods as Product[]) ?? []);
    setPromoComponents((comps as PromoComponent[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const products = useMemo<Product[]>(() => {
    const byId: Record<string, Product> = {};
    for (const p of rawProducts) byId[p.id] = p;
    return rawProducts.map((p) => {
      const reserved = reservedByCart(cart, byId, promoComponents, p.id);
      if (p.category !== PROMOS_CATEGORY) {
        return { ...p, stock: Math.max(0, p.stock - (reserved[p.id] || 0)) };
      }
      const effective = promoEffectiveStock(p.id, promoComponents, byId, reserved);
      return { ...p, stock: effective };
    });
  }, [rawProducts, promoComponents, cart]);

  const categories = useMemo(() => sortCategories([...new Set(products.map((p) => p.category))]), [products]);
  const isSearching = search.trim().length > 0;
  const matchesSearch = (p: Product) => !isSearching || p.name.toLowerCase().includes(search.trim().toLowerCase());

  const cartItems = Object.entries(cart)
    .map(([id, qty]) => {
      const p = products.find((x) => x.id === id);
      return p ? { ...p, qty } : null;
    })
    .filter((x): x is Product & { qty: number } => x !== null);
  const total = cartItems.reduce((sum, i) => sum + i.price * i.qty, 0);

  function addToCart(id: string) {
    const p = products.find((x) => x.id === id);
    const inCart = cart[id] || 0;
    if (!p || p.stock <= inCart) return;
    setCart({ ...cart, [id]: inCart + 1 });
  }

  function removeFromCart(id: string) {
    if (!cart[id]) return;
    const next = { ...cart, [id]: cart[id] - 1 };
    if (next[id] <= 0) delete next[id];
    setCart(next);
  }

  async function confirmSale() {
    if (cartItems.length === 0) return;
    setPlacing(true);
    const { error } = await supabase.rpc("place_order", {
      p_name: customerName.trim() || "Venta en el local",
      p_phone: "-",
      p_address: "",
      p_delivery: false,
      p_items: cartItems.map((i) => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
      p_channel: "local",
    });
    setPlacing(false);
    if (error) {
      toast.error("No se pudo registrar la venta (¿quedó sin stock?): " + error.message);
      load();
      return;
    }
    setCart({});
    setCustomerName("");
    toast.success(`Venta registrada · ${money(total)}`);
    load();
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="font-display text-lg text-ice">VENTA EN EL LOCAL</h1>
        <p className="text-sm text-muted-foreground">Registrá una venta hecha en persona. Descuenta stock igual que un pedido online.</p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar un producto…" className="pl-9" />
      </div>

      {categories.map((cat) => {
        const items = products.filter((p) => p.category === cat).filter(matchesSearch);
        if (items.length === 0) return null;
        return (
          <div key={cat}>
            <h2 className="mb-2 text-sm font-semibold text-ice">{cat}</h2>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {items.map((p) => {
                const inCart = cart[p.id] || 0;
                return (
                  <Card key={p.id} className="flex flex-col gap-1">
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{money(p.price)}</span>
                      <span>{p.stock === 0 ? "sin stock" : `${p.stock} u.`}</span>
                    </div>
                    {p.stock === 0 ? (
                      <div className="rounded-lg bg-night py-1.5 text-center text-xs text-muted-foreground">Agotado</div>
                    ) : inCart > 0 ? (
                      <div className="flex items-center justify-between rounded-lg bg-night px-1 py-1">
                        <button onClick={() => removeFromCart(p.id)} className="grid h-7 w-7 place-items-center rounded-md bg-night2">
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-bold">{inCart}</span>
                        <button
                          onClick={() => addToCart(p.id)}
                          disabled={inCart >= p.stock}
                          className="grid h-7 w-7 place-items-center rounded-md bg-lime text-ink disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <Button onClick={() => addToCart(p.id)} className="py-1.5 text-xs">
                        Agregar
                      </Button>
                    )}
                  </Card>
                );
              })}
            </div>
          </div>
        );
      })}

      {cartItems.length > 0 && (
        <Card className="sticky bottom-4 flex flex-col gap-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {cartItems.map((i) => (
              <span key={i.id}>
                {i.qty}× {i.name}
              </span>
            ))}
          </div>
          <Input placeholder="Nombre del cliente (opcional)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          <div className="flex items-center justify-between">
            <span className="font-display text-lg text-lime">{money(total)}</span>
            <Button onClick={confirmSale} disabled={placing}>
              {placing && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar venta
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
