"use client";

import { ProductPhoto } from "@/components/puestito/product-photo";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ShoppingBag, Plus, X, Package, Store } from "lucide-react";
import { fmtMXN } from "@/components/puestito/ui";
import { cartApi } from "@/lib/storefront/cart-client";
import { isWeighed, unitLabel, unitShort } from "@/lib/units";

export interface CatalogProduct {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  unit: string;
  categoryId: string | null;
  available: number | null; // null = sin control de stock
}

interface Props {
  marketId: string;
  marketName: string;
  stallId: string;
  stallName: string;
  stallNumber: string;
  categories: { id: string; name: string }[];
  products: CatalogProduct[];
}


/** Precio efectivo: promoción si existe y es menor al precio normal. */
function unitPrice(p: CatalogProduct) {
  return p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : p.price;
}

/**
 * Catálogo del puesto. El carrito es el compartido de Puestito
 * (`/api/v1/store/cart`): los productos se acumulan junto con los del
 * resto del marketplace y el pedido se confirma en `/cart` → `/checkout`
 * (recoger en el puesto = pago PAY_AT_STALL).
 */
export default function StallCatalog({
  marketName,
  stallNumber,
  categories,
  products,
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [cartCount, setCartCount] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryId !== "all" && p.categoryId !== categoryId) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, query, categoryId]);

  async function refreshCartSummary() {
    try {
      const { cart } = await cartApi.get();
      setCartCount(cart.itemCount);
      setCartTotal(cart.subtotal);
    } catch {
      // El resumen es informativo; el carrito real vive en /cart.
    }
  }

  async function addToCart(p: CatalogProduct) {
    if (adding) return;
    setAdding(p.id);
    setError("");
    try {
      await cartApi.addItem(p.id, null, 1);
      await refreshCartSummary();
      setDrawerOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo agregar el producto");
    } finally {
      setAdding(null);
    }
  }

  return (
    <div>
      {/* Buscador + categorías */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar en puesto ${stallNumber}…`}
            className="w-full rounded-full border border-[#E4D8C3] bg-white pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#B75D29]/40"
          />
        </div>
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-5 -mx-1 px-1">
          <button
            onClick={() => setCategoryId("all")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              categoryId === "all"
                ? "bg-[#B75D29] text-white"
                : "bg-white border border-[#E4D8C3] text-stone-600 hover:border-[#B75D29]/50"
            }`}
          >
            Todos
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategoryId(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                categoryId === c.id
                  ? "bg-[#B75D29] text-white"
                  : "bg-white border border-[#E4D8C3] text-stone-600 hover:border-[#B75D29]/50"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* Grid de productos estilo storefront */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E4D8C3] bg-white p-12 text-center text-stone-400">
          <Package size={36} className="mx-auto mb-2 text-stone-300" />
          No hay productos{query ? ` para “${query}”` : ""} en este puesto.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {filtered.map((p) => {
            const out = p.available != null && p.available <= 0;
            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-[#E4D8C3] overflow-hidden shadow-sm flex flex-col hover:shadow-md transition"
              >
                <Link href={`/producto/${p.id}`} className="block h-36 sm:h-40 bg-[#F3E9D7] relative">
                  <ProductPhoto src={p.imageUrl} name={p.name} textClassName="text-4xl" />
                  {out && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 text-white text-[10px] font-bold px-2 py-0.5">
                      Agotado
                    </span>
                  )}
                  {!out && unitPrice(p) !== p.price && (
                    <span className="absolute top-2 right-2 rounded-full bg-[#D99D48] text-[#302D24] text-[10px] font-extrabold px-2 py-0.5">
                      Promo
                    </span>
                  )}
                  {p.available != null && !out && p.available <= 5 && (
                    <span className="absolute bottom-2 left-2 rounded-full bg-white/95 text-[#8a5a00] text-[10px] font-bold px-2 py-0.5 shadow-sm">
                      Quedan {p.available}
                    </span>
                  )}
                </Link>
                <div className="p-3 flex flex-col flex-1">
                  <Link href={`/producto/${p.id}`}>
                    <p className="text-sm font-semibold text-[#302D24] line-clamp-2 leading-snug hover:text-[#B75D29]">
                      {p.name}
                    </p>
                  </Link>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    {isWeighed(p.unit) ? `Se vende por ${unitShort(p.unit)} · ajusta el peso en tu carrito` : `por ${unitLabel(p.unit)}`}
                  </p>
                  <div className="mt-auto pt-2.5 flex items-end justify-between gap-2">
                    <div>
                      {unitPrice(p) !== p.price && (
                        <p className="text-[11px] text-stone-400 line-through">{fmtMXN(p.price)}</p>
                      )}
                      <p className="font-extrabold text-[#302D24]">
                        {fmtMXN(unitPrice(p))}
                        {isWeighed(p.unit) && <span className="text-xs font-semibold text-stone-400"> /{unitShort(p.unit)}</span>}
                      </p>
                    </div>
                    <button
                      onClick={() => !out && addToCart(p)}
                      disabled={out || adding === p.id}
                      className="grid h-9 w-9 place-items-center rounded-full bg-[#B75D29] text-white hover:bg-[#302D24] active:scale-90 disabled:opacity-40 transition"
                      aria-label={`Agregar ${p.name}`}
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <p className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[#B93A3A] text-white text-sm font-semibold px-4 py-2 shadow-lg">
          {error}
        </p>
      )}

      {/* Barra flotante → carrito compartido */}
      {cartCount > 0 && (
        <button
          onClick={() => setDrawerOpen(true)}
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full bg-[#B75D29] text-white pl-5 pr-2 py-2 shadow-xl shadow-[#B75D29]/30 hover:bg-[#302D24] transition"
        >
          <ShoppingBag size={18} />
          <span className="text-sm font-semibold">{cartCount} producto{cartCount === 1 ? "" : "s"}</span>
          <span className="rounded-full bg-[#D99D48] text-[#302D24] text-sm font-bold px-3 py-1">
            {fmtMXN(cartTotal)}
          </span>
        </button>
      )}

      {/* Resumen del pedido compartido */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4D8C3]">
              <div>
                <h2 className="font-bold text-[#302D24]">Tu pedido</h2>
                <p className="text-xs text-stone-400">{marketName} · Puesto {stallNumber}</p>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-2 rounded-full hover:bg-stone-100" aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-6">
              <div className="text-center py-8">
                <ShoppingBag size={48} className="mx-auto text-[#B75D29] mb-4" />
                <h3 className="text-lg font-bold text-[#302D24]">
                  {cartCount} producto{cartCount === 1 ? "" : "s"} en tu pedido
                </h3>
                <p className="text-sm text-stone-500 mt-2 leading-relaxed">
                  Tu pedido se confirma en el carrito: puedes pagar en línea con CoDi
                  o pagar al recoger en el puesto.
                </p>
              </div>
            </div>

            <div className="border-t border-[#E4D8C3] px-5 py-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm text-stone-500">Total estimado</span>
                <span className="text-lg font-bold text-[#302D24]">{fmtMXN(cartTotal)}</span>
              </div>
              <button
                onClick={() => router.push("/cart")}
                className="w-full rounded-xl bg-[#B75D29] text-white font-bold py-3.5 text-sm hover:bg-[#302D24] transition flex items-center justify-center gap-2"
              >
                <Store size={17} />
                Ver mi pedido y pagar
              </button>
              <button
                onClick={() => setDrawerOpen(false)}
                className="w-full mt-2 rounded-xl border border-[#E4D8C3] text-[#302D24] font-semibold py-2.5 text-sm hover:bg-stone-50 transition"
              >
                Seguir comprando
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
