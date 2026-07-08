export function money(n: number): string {
  return Number(n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
}

export function formatDateShort(iso: string): string {
  return iso.slice(5, 10); // "MM-DD"
}
