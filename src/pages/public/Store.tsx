import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Minus, X, Truck, Store as StoreIcon, CheckCircle2, Camera, MessageCircle, Link2, Music2, Loader2, ChevronDown, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PROMOS_CATEGORY, type Product, type PromoComponent, type Settings } from "@/lib/types";
import { promoEffectiveStock, reservedByCart, sortCategories } from "@/lib/promos";
import { money } from "@/lib/format";
import { Header } from "@/components/Header";
import { Input } from "@/components/ui";

// lucide-react ya no incluye logos de marca (trademark); usamos íconos genéricos equivalentes.
const SOCIAL_META: Record<string, { label: string; icon: typeof Camera }> = {
  instagram: { label: "Instagram", icon: Camera },
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  facebook: { label: "Facebook", icon: Link2 },
  tiktok: { label: "TikTok", icon: Music2 },
};

type CartMap = Record<string, number>;

export function Store() {
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [promoComponents, setPromoComponents] = useState<PromoComponent[]>([]);
  const [settings, setSettings] = useState<Settings>({ id: 1, shipping_cost: 0, socials: {} });
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<CartMap>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState({ name: "", phone: "", address: "", delivery: true });
  const [placing, setPlacing] = useState(false);
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({ [PROMOS_CATEGORY]: true });
  const [search, setSearch] = useState("");

  async function loadAll() {
    // Mientras algunos productos todavía tengan la foto vieja en base64 incrustada en la
    // columna `image` (varios KB cada una), pedirla junto con el resto retrasa el primer
    // render varios segundos. Traemos el catálogo SIN fotos primero (rápido) y las fotos
    // aparte, así el cliente ve productos y precios casi al instante.
    const [{ data: prods }, { data: settingsRow }, { data: comps }] = await Promise.all([
      // cost_price no es legible por el público (permiso a nivel de columna en la base):
      // pedimos explícitamente el resto, nunca "*".
      supabase
        .from("products")
        .select("id, name, category, price, stock, max_stock, icon, active, created_at, updated_at")
        .eq("active", true)
        .order("category")
        .order("name"),
      supabase.from("settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("promo_components").select("*"),
    ]);
    setRawProducts(((prods as Product[]) ?? []).map((p) => ({ ...p, image: null })));
    setPromoComponents((comps as PromoComponent[]) ?? []);
    if (settingsRow) setSettings(settingsRow as Settings);
    setLoading(false);

    const { data: images } = await supabase.from("products").select("id, image").eq("active", true);
    if (!images) return;
    const imageById = new Map(images.map((i) => [i.id, i.image as string | null]));
    setRawProducts((prev) => prev.map((p) => (imageById.has(p.id) ? { ...p, image: imageById.get(p.id) ?? null } : p)));
  }

  useEffect(() => {
    loadAll();
  }, []);

  // El stock de las promos no viene de la tabla: se calcula desde sus componentes,
  // descontando lo que otras líneas del carrito (otra promo, o el ingrediente pedido
  // suelto) ya están reservando del mismo producto compartido.
  const products = useMemo<Product[]>(() => {
    const byId: Record<string, Product> = {};
    for (const p of rawProducts) byId[p.id] = p;
    return rawProducts.map((p) => {
      const reserved = reservedByCart(cart, byId, promoComponents, p.id);
      if (p.category !== PROMOS_CATEGORY) {
        return { ...p, stock: Math.max(0, p.stock - (reserved[p.id] || 0)) };
      }
      const effective = promoEffectiveStock(p.id, promoComponents, byId, reserved);
      return { ...p, stock: effective, max_stock: Math.max(p.max_stock || 1, effective || 1) };
    });
  }, [rawProducts, promoComponents, cart]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    set.add(PROMOS_CATEGORY);
    return sortCategories([...set]);
  }, [products]);

  const isSearching = search.trim().length > 0;
  const visibleProducts = useMemo(() => {
    if (!isSearching) return products;
    const q = search.trim().toLowerCase();
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search, isSearching]);

  const cartItems = Object.entries(cart)
    .map(([id, qty]) => {
      const p = products.find((x) => x.id === id);
      return p ? { ...p, qty } : null;
    })
    .filter((x): x is Product & { qty: number } => x !== null);

  const cartCount = cartItems.reduce((sum, i) => sum + i.qty, 0);
  const subtotal = cartItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const shipping = checkout.delivery ? Number(settings.shipping_cost || 0) : 0;
  const total = subtotal + shipping;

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

  async function placeOrder() {
    if (cartItems.length === 0) return;
    if (!checkout.name.trim() || !checkout.phone.trim() || (checkout.delivery && !checkout.address.trim())) {
      toast.error("Completá nombre, celular" + (checkout.delivery ? " y dirección." : "."));
      return;
    }
    setPlacing(true);
    const { error } = await supabase.rpc("place_order", {
      p_name: checkout.name,
      p_phone: checkout.phone,
      p_address: checkout.delivery ? checkout.address : "",
      p_delivery: checkout.delivery,
      p_items: cartItems.map((i) => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
      p_channel: "online",
    });
    setPlacing(false);
    if (error) {
      toast.error("No pudimos tomar el pedido (¿quedó sin stock?). Probá de nuevo.");
      await loadAll();
      return;
    }
    const firstName = checkout.name.split(" ")[0];
    setCart({});
    setCheckout({ name: "", phone: "", address: "", delivery: true });
    setCartOpen(false);
    await loadAll();
    toast.success(`¡Pedido recibido, ${firstName}! Te contactamos por WhatsApp.`, {
      icon: <CheckCircle2 className="h-4 w-4" />,
      duration: 5000,
    });
  }

  return (
    <div className="min-h-screen">
      <Header cartCount={cartCount} onCartClick={() => setCartOpen(true)} />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-8">
        <section className="flex flex-col items-center rounded-3xl bg-night2 p-6 text-center md:p-10">
          <img src="/logo.png" alt="Cerme Delivery" className="h-40 w-auto drop-shadow-[0_8px_30px_rgba(0,0,0,0.4)] md:h-56 lg:h-64" />
          <h1 className="font-display mt-5 text-3xl leading-[0.95] md:text-5xl">
            <span className="text-lime">BEBIDAS FRÍAS,</span>
            <br />
            EN LA PUERTA DE TU CASA.
          </h1>
          <p className="mt-3 max-w-xl text-sm text-muted-foreground md:text-base">
            Stock real, actualizado al pedido. Elegí, agregá al carrito y listo.
          </p>
        </section>

        {!loading && products.length > 0 && (
          <div className="relative mt-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar un producto…"
              className="pl-9"
            />
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : products.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
            Todavía no hay productos cargados.
          </div>
        ) : isSearching && visibleProducts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
            No encontramos productos para "{search}".
          </div>
        ) : (
          categories.map((cat) => {
            const items = visibleProducts.filter((p) => p.category === cat);
            const isPromo = cat === PROMOS_CATEGORY;
            // Fuera de una búsqueda, Promos siempre se muestra (aunque esté vacía); el resto
            // de categorías se ocultan si no tienen productos. Buscando, se ocultan todas
            // las categorías sin resultados, Promos incluida.
            if (items.length === 0 && !(isPromo && !isSearching)) return null;
            const isOpen = isSearching || (openCats[cat] ?? false);
            return (
              <section key={cat} className="mt-6">
                <button
                  type="button"
                  onClick={() => setOpenCats((s) => ({ ...s, [cat]: !isOpen }))}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between rounded-2xl bg-night2 px-4 py-3 text-left hover:bg-night"
                >
                  <span className="font-display text-xl text-ice">
                    {cat.toUpperCase()}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {items.length} {items.length === 1 ? "producto" : "productos"}
                    </span>
                  </span>
                  <ChevronDown className={`h-5 w-5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="mt-3">
                    {items.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                        Próximamente vas a ver promos acá.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                        {items.map((p) => {
                          const pct = Math.max(0, Math.min(1, p.stock / (p.max_stock || 1)));
                          const low = pct <= 0.2;
                          const inCart = cart[p.id] || 0;
                          return (
                            <div key={p.id} className="flex flex-col rounded-2xl bg-night2 p-3">
                              <div className="relative aspect-square overflow-hidden rounded-xl bg-night">
                                {p.image ? (
                                  <img src={p.image} alt={p.name} className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex h-full items-center justify-center text-5xl">{p.icon || "🥤"}</div>
                                )}
                              </div>
                              <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-tight">{p.name}</h3>
                              <div className="mt-1 flex items-baseline justify-between">
                                <span className="font-display text-lg text-lime">{money(p.price)}</span>
                                <span className={`text-[11px] font-medium ${low ? "text-copper" : "text-muted-foreground"}`}>
                                  {p.stock === 0 ? "SIN STOCK" : `${p.stock} u.`}
                                </span>
                              </div>
                              <div className="mt-3">
                                {p.stock === 0 ? (
                                  <div className="rounded-lg bg-night py-2 text-center text-xs text-muted-foreground">Agotado</div>
                                ) : inCart > 0 ? (
                                  <div className="flex items-center justify-between rounded-lg bg-night px-1 py-1">
                                    <button
                                      onClick={() => removeFromCart(p.id)}
                                      aria-label={`Quitar una unidad de ${p.name}`}
                                      className="grid h-7 w-7 place-items-center rounded-md bg-night2"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <span className="font-bold">{inCart}</span>
                                    <button
                                      onClick={() => addToCart(p.id)}
                                      disabled={inCart >= p.stock}
                                      aria-label={`Agregar una unidad de ${p.name}`}
                                      className="grid h-7 w-7 place-items-center rounded-md bg-lime text-ink disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => addToCart(p.id)}
                                    className="w-full rounded-lg bg-lime py-2 text-sm font-bold text-ink hover:opacity-90"
                                  >
                                    Agregar
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })
        )}

        {Object.values(settings.socials || {}).some(Boolean) && (
          <section className="mt-14">
            <h2 className="font-display mb-4 text-xl text-ice">SEGUINOS</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(SOCIAL_META).map(([key, meta]) => {
                const href = settings.socials?.[key];
                if (!href) return null;
                const Icon = meta.icon;
                return (
                  <a
                    key={key}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-full border border-border bg-night2 px-4 py-2 text-sm font-medium hover:border-lime"
                  >
                    <Icon className="h-4 w-4" /> {meta.label}
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/60" onClick={() => setCartOpen(false)} />
          <div className="relative h-full w-full max-w-md overflow-y-auto bg-night2 p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl">TU PEDIDO</h2>
              <button onClick={() => setCartOpen(false)} aria-label="Cerrar carrito" className="rounded-md p-1 hover:bg-night">
                <X className="h-5 w-5" />
              </button>
            </div>
            {cartItems.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Todavía no agregaste bebidas.</p>
            ) : (
              <>
                <div className="space-y-2">
                  {cartItems.map((i) => (
                    <div key={i.id} className="flex items-center gap-3 rounded-xl bg-night p-2.5">
                      <div className="grid h-12 w-12 place-items-center overflow-hidden rounded-lg bg-night2 text-2xl">
                        {i.image ? <img src={i.image} alt="" className="h-full w-full object-cover" /> : i.icon || "🥤"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{i.name}</div>
                        <div className="text-xs text-muted-foreground">{money(i.price)} c/u</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => removeFromCart(i.id)}
                          aria-label={`Quitar una unidad de ${i.name}`}
                          className="grid h-7 w-7 place-items-center rounded-md bg-night2"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center font-bold">{i.qty}</span>
                        <button
                          onClick={() => addToCart(i.id)}
                          disabled={i.qty >= i.stock}
                          aria-label={`Agregar una unidad de ${i.name}`}
                          className="grid h-7 w-7 place-items-center rounded-md bg-lime text-ink disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <label
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${checkout.delivery ? "border-lime bg-night" : "border-border"}`}
                  >
                    <input type="radio" name="delivery" checked={checkout.delivery} onChange={() => setCheckout({ ...checkout, delivery: true })} className="accent-lime" />
                    <Truck className="h-4 w-4" /> Envío (+{money(settings.shipping_cost)})
                  </label>
                  <label
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${!checkout.delivery ? "border-lime bg-night" : "border-border"}`}
                  >
                    <input type="radio" name="delivery" checked={!checkout.delivery} onChange={() => setCheckout({ ...checkout, delivery: false })} className="accent-lime" />
                    <StoreIcon className="h-4 w-4" /> Retiro
                  </label>
                </div>

                <div className="mt-4 space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{money(subtotal)}</span>
                  </div>
                  {checkout.delivery && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Envío</span>
                      <span>{money(shipping)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                    <span>Total</span>
                    <span className="text-lime">{money(total)}</span>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <Input placeholder="Tu nombre" value={checkout.name} onChange={(e) => setCheckout({ ...checkout, name: e.target.value })} />
                  <Input
                    placeholder="Celular (con código de área)"
                    value={checkout.phone}
                    onChange={(e) => setCheckout({ ...checkout, phone: e.target.value })}
                  />
                  {checkout.delivery && (
                    <Input
                      placeholder="Dirección de entrega"
                      value={checkout.address}
                      onChange={(e) => setCheckout({ ...checkout, address: e.target.value })}
                    />
                  )}
                </div>

                <button
                  onClick={placeOrder}
                  disabled={placing}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-lime py-3 font-bold text-ink hover:opacity-90 disabled:opacity-60"
                >
                  {placing && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar pedido
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
