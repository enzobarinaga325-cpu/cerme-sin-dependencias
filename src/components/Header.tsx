import { Link } from "react-router-dom";
import { ShoppingCart, Lock, LayoutGrid } from "lucide-react";

type Props = {
  cartCount?: number;
  onCartClick?: () => void;
  showCart?: boolean;
};

export function Header({ cartCount = 0, onCartClick, showCart = true }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-night/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <Link to="/" aria-label="Cerme Delivery — ir al inicio" className="flex items-center gap-2">
          <img src="/logo.png" alt="Logo de Cerme Delivery" className="h-14 w-auto md:h-16" />
        </Link>
        <nav aria-label="Navegación principal" className="flex items-center gap-2">
          <Link
            to="/"
            aria-label="Ir a la tienda"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-frost hover:bg-night2"
          >
            <LayoutGrid className="h-4 w-4" /> Tienda
          </Link>
          <Link
            to="/admin"
            aria-label="Ir al panel de administración"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-frost hover:bg-night2"
          >
            <Lock className="h-4 w-4" /> Admin
          </Link>
          {showCart && (
            <button
              onClick={onCartClick}
              aria-label={`Abrir carrito${cartCount > 0 ? ` (${cartCount} artículos)` : ""}`}
              className="flex items-center gap-1.5 rounded-lg bg-lime px-3 py-2 text-sm font-bold text-ink hover:opacity-90"
            >
              <ShoppingCart className="h-4 w-4" /> {cartCount > 0 ? cartCount : ""}
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
