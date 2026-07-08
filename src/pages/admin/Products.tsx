import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Minus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { PROMOS_CATEGORY, type Product, type PromoComponent } from "@/lib/types";
import { promoEffectiveStock, sortCategories } from "@/lib/promos";
import { uploadProductImage } from "@/lib/images";
import { money } from "@/lib/format";
import { Button, Card, Input, Label } from "@/components/ui";

type NewProductDraft = { name: string; price: string; cost_price: string; stock: string; image: string };
const blankDraft = (): NewProductDraft => ({ name: "", price: "", cost_price: "", stock: "", image: "" });

/** Evita categorías duplicadas por mayúsculas/espacios: reusa el nombre ya existente si coincide. */
function canonicalCategory(input: string, existing: string[]): string {
  const trimmed = input.trim();
  const match = existing.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  return match ?? trimmed;
}

export function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [promoComponents, setPromoComponents] = useState<PromoComponent[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({});
  const [extraCats, setExtraCats] = useState<string[]>([]);
  const [newByCat, setNewByCat] = useState<Record<string, NewProductDraft>>({});
  const [compDraft, setCompDraft] = useState<Record<string, { component_id: string; qty: string }>>({});
  const [editing, setEditing] = useState<Product | null>(null);
  const [editDraft, setEditDraft] = useState({ name: "", cost_price: "", price: "", stock: "" });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  async function load() {
    const [{ data: prods }, { data: comps }] = await Promise.all([
      supabase.from("products").select("*").order("category").order("name"),
      supabase.from("promo_components").select("*"),
    ]);
    setProducts((prods as Product[]) ?? []);
    setPromoComponents((comps as PromoComponent[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(
    () => sortCategories([...new Set([PROMOS_CATEGORY, ...products.map((p) => p.category), ...extraCats])]),
    [products, extraCats],
  );
  const productsByCategory = useMemo(() => {
    const map: Record<string, Product[]> = {};
    for (const c of categories) map[c] = [];
    for (const p of products) (map[p.category] ??= []).push(p);
    return map;
  }, [products, categories]);
  const productsById = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const isSearching = search.trim().length > 0;
  const matchesSearch = (p: Product) => !isSearching || p.name.toLowerCase().includes(search.trim().toLowerCase());

  function getDraft(cat: string) {
    return newByCat[cat] ?? blankDraft();
  }
  function setDraft(cat: string, patch: Partial<NewProductDraft>) {
    setNewByCat((m) => ({ ...m, [cat]: { ...getDraft(cat), ...patch } }));
  }

  function createCategory() {
    const raw = window.prompt("Nombre de la nueva categoría:");
    if (!raw) return;
    const name = canonicalCategory(raw, categories);
    if (categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      toast.error("Esa categoría ya existe");
      return;
    }
    setExtraCats((xs) => [...xs, name]);
    setOpenCats((m) => ({ ...m, [name]: true }));
  }

  async function submitNewProduct(cat: string) {
    const draft = getDraft(cat);
    if (!draft.name.trim() || !draft.price) {
      toast.error("Completá nombre y precio");
      return;
    }
    setSaving(true);
    const stock = Math.max(0, Number(draft.stock) || 0);
    const { data, error } = await supabase
      .from("products")
      .insert({
        name: draft.name.trim(),
        category: cat,
        price: Number(draft.price) || 0,
        cost_price: Number(draft.cost_price) || 0,
        stock,
        max_stock: Math.max(stock, 1),
        icon: "🥤",
        image: draft.image || null,
      })
      .select()
      .single();
    setSaving(false);
    if (error) {
      toast.error("No se pudo agregar el producto: " + error.message);
      return;
    }
    setProducts((prev) => [...prev, data as Product]);
    setNewByCat((m) => ({ ...m, [cat]: blankDraft() }));
    setExtraCats((xs) => xs.filter((c) => c !== cat));
    toast.success("Producto agregado");
  }

  async function patchProduct(id: string, patch: Partial<Product>) {
    setSaving(true);
    const { error } = await supabase.from("products").update(patch).eq("id", id);
    setSaving(false);
    if (error) {
      toast.error("Error al guardar: " + error.message);
      return;
    }
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  async function deleteProduct(id: string, name: string) {
    if (!confirm(`¿Eliminar "${name}"? Esta acción no se puede deshacer.`)) return;
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) {
      toast.error(
        error.code === "23503"
          ? `No se puede borrar "${name}" porque es componente de una promo. Quitalo de la promo primero.`
          : "No se pudo borrar: " + error.message,
      );
      return;
    }
    setProducts((prev) => prev.filter((p) => p.id !== id));
  }

  async function adjustStock(product: Product, delta: number) {
    const next = Math.max(0, product.stock + delta);
    await patchProduct(product.id, { stock: next, max_stock: Math.max(product.max_stock, next) });
  }

  async function handleImageUpload(file: File, onDone: (url: string) => void) {
    try {
      onDone(await uploadProductImage(file));
    } catch (e) {
      toast.error("No se pudo subir la imagen: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function openEdit(p: Product) {
    setEditing(p);
    setEditDraft({ name: p.name, cost_price: String(p.cost_price ?? 0), price: String(p.price ?? 0), stock: String(p.stock ?? 0) });
  }

  async function saveEdit() {
    if (!editing) return;
    const name = editDraft.name.trim();
    if (!name) {
      toast.error("El nombre no puede estar vacío");
      return;
    }
    const cost_price = Number(editDraft.cost_price) || 0;
    const price = Number(editDraft.price) || 0;
    const isPromo = editing.category === PROMOS_CATEGORY;
    const patch: Partial<Product> = isPromo
      ? { name, cost_price, price }
      : { name, cost_price, price, stock: Math.max(0, Number(editDraft.stock) || 0), max_stock: Math.max(editing.max_stock || 1, Number(editDraft.stock) || 0) };
    await patchProduct(editing.id, patch);
    setEditing(null);
    toast.success("Producto actualizado");
  }

  async function addPromoComponent(promoId: string) {
    const draft = compDraft[promoId];
    if (!draft?.component_id) {
      toast.error("Elegí un producto");
      return;
    }
    const qty = Math.max(1, Number(draft.qty) || 1);
    const { data, error } = await supabase.from("promo_components").insert({ promo_id: promoId, component_id: draft.component_id, qty }).select().single();
    if (error) {
      toast.error(error.code === "23505" ? "Ese producto ya está en la promo" : "No se pudo agregar: " + error.message);
      return;
    }
    setPromoComponents((cs) => [...cs, data as PromoComponent]);
    setCompDraft((m) => ({ ...m, [promoId]: { component_id: "", qty: "1" } }));
  }

  async function updatePromoComponentQty(id: string, qty: number) {
    const n = Math.max(1, qty || 1);
    const { error } = await supabase.from("promo_components").update({ qty: n }).eq("id", id);
    if (error) {
      toast.error("No se pudo actualizar: " + error.message);
      return;
    }
    setPromoComponents((cs) => cs.map((c) => (c.id === id ? { ...c, qty: n } : c)));
  }

  async function removePromoComponent(id: string) {
    const { error } = await supabase.from("promo_components").delete().eq("id", id);
    if (error) {
      toast.error("No se pudo quitar: " + error.message);
      return;
    }
    setPromoComponents((cs) => cs.filter((c) => c.id !== id));
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-lg text-ice">CATEGORÍAS Y PRODUCTOS</h1>
          {saving && <span className="text-xs text-muted-foreground">Guardando…</span>}
        </div>
        <Button onClick={createCategory}>
          <Plus className="h-3.5 w-3.5" /> Nueva categoría
        </Button>
      </div>

      <p className="-mt-2 text-[11px] text-muted-foreground">
        La categoría <span className="text-ice">Promos</span> siempre aparece primera en la tienda. Su stock se calcula desde los componentes que le
        cargues, no se edita a mano.
      </p>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar un producto…" className="pl-9" />
      </div>

      <div className="flex flex-col gap-2">
        {categories.map((cat) => {
          const items = (productsByCategory[cat] ?? []).filter(matchesSearch);
          if (isSearching && items.length === 0) return null;
          const draft = getDraft(cat);
          const open = isSearching || !!openCats[cat];
          return (
            <Card key={cat} className="p-0">
              <button type="button" onClick={() => setOpenCats((m) => ({ ...m, [cat]: !open }))} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <div className="flex items-center gap-2">
                  <span className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
                  <span className="font-display text-base text-ice">{cat}</span>
                  <span className="rounded-full bg-night px-2 py-0.5 text-[10px] text-muted-foreground">{items.length}</span>
                </div>
              </button>
              {open && (
                <div className="flex flex-col gap-3 border-t border-border p-3">
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-night p-3 md:grid-cols-6">
                    <label className="col-span-2 flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-night2 md:col-span-1">
                      {draft.image ? <img src={draft.image} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6 text-muted-foreground" />}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleImageUpload(e.target.files[0], (dataUrl) => setDraft(cat, { image: dataUrl }))}
                      />
                    </label>
                    <Input className="col-span-2 md:col-span-2" placeholder="Nombre del producto" value={draft.name} onChange={(e) => setDraft(cat, { name: e.target.value })} />
                    <Input type="number" min={0} placeholder="Costo" value={draft.cost_price} onChange={(e) => setDraft(cat, { cost_price: e.target.value })} />
                    <Input type="number" min={0} placeholder="Venta" value={draft.price} onChange={(e) => setDraft(cat, { price: e.target.value })} />
                    {cat === PROMOS_CATEGORY ? (
                      <div className="grid place-items-center rounded-lg bg-night2 px-2 py-2 text-center text-[10px] text-muted-foreground">Stock = componentes</div>
                    ) : (
                      <Input type="number" min={0} placeholder="Stock" value={draft.stock} onChange={(e) => setDraft(cat, { stock: e.target.value })} />
                    )}
                    <Button className="col-span-2 md:col-span-6" onClick={() => submitNewProduct(cat)}>
                      + Agregar producto a {cat}
                    </Button>
                  </div>

                  {items.length === 0 ? (
                    <div className="rounded-lg bg-night p-4 text-center text-xs text-muted-foreground">Todavía no hay productos en esta categoría.</div>
                  ) : (
                    items.map((p) => {
                      const isPromo = p.category === PROMOS_CATEGORY;
                      const components = promoComponents.filter((c) => c.promo_id === p.id);
                      const effectiveStock = isPromo ? promoEffectiveStock(p.id, promoComponents, productsById) : p.stock;
                      const draftComp = compDraft[p.id] ?? { component_id: "", qty: "1" };
                      const candidateProducts = products.filter((x) => x.category !== PROMOS_CATEGORY && !components.some((c) => c.component_id === x.id));
                      return (
                        <div key={p.id} className="min-w-0 overflow-hidden rounded-lg bg-night p-3">
                          <div className="flex items-center gap-3">
                            <label className="grid h-14 w-14 cursor-pointer place-items-center overflow-hidden rounded-lg bg-night2 text-2xl">
                              {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : p.icon || "🥤"}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => e.target.files?.[0] && handleImageUpload(e.target.files[0], (dataUrl) => patchProduct(p.id, { image: dataUrl }))}
                              />
                            </label>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold">{p.name}</div>
                              <div className="text-xs text-muted-foreground">{p.category}</div>
                            </div>
                            <button onClick={() => openEdit(p)} className="rounded-md p-2 text-ice hover:bg-night2" aria-label={`Editar ${p.name}`}>
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button onClick={() => deleteProduct(p.id, p.name)} className="rounded-md p-2 text-copper hover:bg-night2" aria-label={`Borrar ${p.name}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                            <div>
                              <div className="mb-1 text-[10px] uppercase text-muted-foreground">Costo</div>
                              <Input
                                type="number"
                                defaultValue={p.cost_price ?? 0}
                                min={0}
                                onBlur={(e) => Number(e.target.value) !== p.cost_price && patchProduct(p.id, { cost_price: Number(e.target.value) || 0 })}
                              />
                            </div>
                            <div>
                              <div className="mb-1 text-[10px] uppercase text-muted-foreground">Venta</div>
                              <Input
                                type="number"
                                defaultValue={p.price}
                                min={0}
                                onBlur={(e) => Number(e.target.value) !== p.price && patchProduct(p.id, { price: Number(e.target.value) || 0 })}
                              />
                            </div>
                            <div>
                              <div className="mb-1 text-[10px] uppercase text-muted-foreground">Ganancia / u.</div>
                              <div className={`rounded-md bg-night2 px-2 py-1 text-sm font-mono ${p.price - (p.cost_price || 0) >= 0 ? "text-lime" : "text-copper"}`}>
                                {money(p.price - (p.cost_price || 0))}
                              </div>
                            </div>
                            <div>
                              <div className="mb-1 text-[10px] uppercase text-muted-foreground">Stock</div>
                              {isPromo ? (
                                <div className={`rounded-md bg-night2 px-2 py-1 text-center text-sm font-mono ${effectiveStock === 0 ? "text-copper" : "text-lime"}`}>
                                  {effectiveStock} {effectiveStock === 0 && components.length === 0 ? "(sin componentes)" : ""}
                                </div>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <button onClick={() => adjustStock(p, -1)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-night2">
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <Input
                                    type="number"
                                    value={p.stock}
                                    min={0}
                                    className="text-center"
                                    onChange={(e) => patchProduct(p.id, { stock: Math.max(0, Number(e.target.value) || 0) })}
                                  />
                                  <button onClick={() => adjustStock(p, 1)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-lime text-ink">
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {isPromo && (
                            <div className="mt-3 min-w-0 rounded-md border border-border bg-night2 p-2">
                              <div className="mb-2 text-[10px] uppercase text-muted-foreground">Componentes de la promo</div>
                              {components.length === 0 ? (
                                <div className="rounded bg-night p-2 text-center text-[11px] text-muted-foreground">Agregá los productos que componen esta promo.</div>
                              ) : (
                                <div className="space-y-1">
                                  {components.map((c) => {
                                    const componentProduct = productsById[c.component_id];
                                    return (
                                      <div key={c.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded bg-night px-2 py-1.5 text-xs">
                                        <span className="min-w-0 flex-1 truncate">{componentProduct ? `${componentProduct.name} · ${componentProduct.category}` : "(producto eliminado)"}</span>
                                        <span className="shrink-0 text-muted-foreground">Stock: {componentProduct?.stock ?? 0}</span>
                                        <input
                                          type="number"
                                          min={1}
                                          defaultValue={c.qty}
                                          onBlur={(e) => Number(e.target.value) !== c.qty && updatePromoComponentQty(c.id, Number(e.target.value))}
                                          className="w-14 shrink-0 rounded border border-border bg-night2 px-1.5 py-0.5 text-center"
                                        />
                                        <span className="shrink-0 text-muted-foreground">u.</span>
                                        <button onClick={() => removePromoComponent(c.id)} className="shrink-0 rounded p-1 text-copper hover:bg-night2">
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                                <select
                                  value={draftComp.component_id}
                                  onChange={(e) => setCompDraft((m) => ({ ...m, [p.id]: { ...draftComp, component_id: e.target.value } }))}
                                  className="w-full min-w-0 flex-1 basis-full rounded border border-border bg-night px-2 py-1 text-xs sm:basis-auto"
                                >
                                  <option value="">Elegí un producto…</option>
                                  {candidateProducts.map((cp) => (
                                    <option key={cp.id} value={cp.id}>
                                      {cp.category} · {cp.name}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={1}
                                  value={draftComp.qty}
                                  onChange={(e) => setCompDraft((m) => ({ ...m, [p.id]: { ...draftComp, qty: e.target.value } }))}
                                  className="w-14 shrink-0 rounded border border-border bg-night px-1.5 py-1 text-center text-xs"
                                />
                                <button onClick={() => addPromoComponent(p.id)} className="shrink-0 rounded bg-lime px-2 py-1 text-xs font-bold text-ink">
                                  + Add
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-md rounded-2xl bg-night2 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg">EDITAR PRODUCTO</h2>
              <button onClick={() => setEditing(null)} className="rounded-md p-1 hover:bg-night" aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <Label>Nombre</Label>
                <Input value={editDraft.name} onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Precio de costo</Label>
                  <Input type="number" min={0} value={editDraft.cost_price} onChange={(e) => setEditDraft((d) => ({ ...d, cost_price: e.target.value }))} />
                </div>
                <div>
                  <Label>Precio de venta</Label>
                  <Input type="number" min={0} value={editDraft.price} onChange={(e) => setEditDraft((d) => ({ ...d, price: e.target.value }))} />
                </div>
              </div>
              <div>
                <Label>Stock</Label>
                {editing.category === PROMOS_CATEGORY ? (
                  <div className="rounded-md bg-night px-3 py-2 text-xs text-muted-foreground">El stock de una promo se calcula desde sus componentes.</div>
                ) : (
                  <Input type="number" min={0} value={editDraft.stock} onChange={(e) => setEditDraft((d) => ({ ...d, stock: e.target.value }))} />
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>
                Cancelar
              </Button>
              <Button onClick={saveEdit} disabled={saving}>
                {saving ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
