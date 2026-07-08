import { PROMOS_CATEGORY, type Product, type PromoComponent } from "./types";

/**
 * El stock de una promo no se guarda: se calcula al vuelo como el mínimo entre
 * floor(stock del componente / cantidad que usa la promo), para cada componente.
 * Devuelve 0 si la promo no tiene componentes cargados o falta alguno.
 *
 * `reservedById` (opcional) resta, de cada componente, las unidades que ya están
 * comprometidas en OTRAS líneas del carrito (otra promo que comparte el mismo
 * ingrediente, o el ingrediente pedido suelto) — así una promo no ofrece más stock
 * del que realmente queda disponible una vez descontado lo que el cliente ya cargó.
 */
export function promoEffectiveStock(
  promoId: string,
  components: PromoComponent[],
  productsById: Record<string, Pick<Product, "stock">>,
  reservedById: Record<string, number> = {},
): number {
  const comps = components.filter((c) => c.promo_id === promoId);
  if (comps.length === 0) return 0;
  let min = Infinity;
  for (const c of comps) {
    const p = productsById[c.component_id];
    if (!p || c.qty <= 0) return 0;
    const available = p.stock - (reservedById[c.component_id] || 0);
    min = Math.min(min, Math.floor(available / c.qty));
  }
  return Number.isFinite(min) ? Math.max(0, min) : 0;
}

/**
 * Cuenta, para cada producto, cuántas unidades ya están reservadas por las líneas
 * del carrito (excepto `excludeId`, la línea que se está evaluando): directo si el
 * producto se pidió suelto, o vía sus componentes si lo que está en el carrito es
 * una promo que lo usa como ingrediente.
 */
export function reservedByCart(
  cart: Record<string, number>,
  productsById: Record<string, Pick<Product, "category">>,
  components: PromoComponent[],
  excludeId: string,
): Record<string, number> {
  const reserved: Record<string, number> = {};
  for (const [id, qty] of Object.entries(cart)) {
    if (id === excludeId || qty <= 0) continue;
    const p = productsById[id];
    if (!p) continue;
    if (p.category === PROMOS_CATEGORY) {
      for (const c of components.filter((comp) => comp.promo_id === id)) {
        reserved[c.component_id] = (reserved[c.component_id] || 0) + c.qty * qty;
      }
    } else {
      reserved[id] = (reserved[id] || 0) + qty;
    }
  }
  return reserved;
}

export function sortCategories(categories: string[]): string[] {
  const rest = categories.filter((c) => c !== PROMOS_CATEGORY).sort((a, b) => a.localeCompare(b, "es"));
  return [PROMOS_CATEGORY, ...rest];
}
