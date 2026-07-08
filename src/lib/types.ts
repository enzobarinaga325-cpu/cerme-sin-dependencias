export const PROMOS_CATEGORY = "Promos";

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  // El público (anon) no tiene permiso de lectura sobre esta columna a nivel de base de
  // datos, así que la tienda pública nunca la pide y acá queda undefined.
  cost_price?: number;
  stock: number;
  max_stock: number;
  icon: string | null;
  image: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type PromoComponent = {
  id: string;
  promo_id: string;
  component_id: string;
  qty: number;
};

export type Settings = {
  id: number;
  shipping_cost: number;
  socials: Record<string, string>;
};

export type OrderItem = { id: string; name: string; price: number; cost_price?: number; qty: number };

export type OrderStatus = "pendiente" | "completado";
export type OrderChannel = "online" | "local";

export type Order = {
  id: string;
  customer_name: string;
  phone: string;
  address: string | null;
  delivery: boolean;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  total: number;
  status: string;
  channel: OrderChannel;
  created_at: string;
};
