import type { Order } from "./types";
import { money } from "./format";

// Datos fijos del negocio. Si cambian, es el único lugar a tocar.
const TRANSFER_ALIAS = "Bebidas.cerme";
const PICKUP_ADDRESS = "Yrigoyen 330";

export function orderConfirmationLink(order: Order): string {
  const digits = (order.phone || "").replace(/\D/g, "");
  const itemsTxt = order.items.map((i) => `${i.qty}x ${i.name}`).join(", ");
  const paymentNote =
    `Si abonás por transferencia, el alias es: ${TRANSFER_ALIAS}. Una vez realizada, por favor envianos el comprobante.\n\n` +
    `Si vas a pagar en efectivo, avisanos por este medio.`;

  const msg = order.delivery
    ? `¡Hola, ${order.customer_name}! 👋\n\nTu pedido de Cerme Delivery (${itemsTxt}) ya está en camino 🚚.\n\n💰 Total: ${money(order.total)}\n\n${paymentNote}\n\n¡Gracias por elegirnos! 🍻`
    : `¡Hola, ${order.customer_name}! 👋\n\nTu pedido de Cerme Delivery (${itemsTxt}) ya está listo para retirar por ${PICKUP_ADDRESS} 🍻.\n\n💰 Total: ${money(order.total)}\n\n${paymentNote}\n\n¡Gracias por elegirnos! 🍻`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
