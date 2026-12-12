"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { cartApi, type CartData } from "@/lib/storefront/cart-client";
import { fmtMXN } from "@/lib/format";
import { formatQty, isWeighed, qtyStep, roundQty, unitShort } from "@/lib/units";
import { Trash2, Minus, Plus, Ticket, ArrowRight } from "lucide-react";

export default function CartPage() {
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [coupon, setCoupon] = useState("");
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await cartApi.get();
      setCart(data.cart);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando el carrito");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga inicial al montar: load() actualiza el estado cuando responde la API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function changeQty(id: string, qty: number) {
    if (qty <= 0) return remove(id);
    try {
      const { cart: c } = await cartApi.updateItem(id, qty);
      setCart(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  }

  async function remove(id: string) {
    try {
      const { cart: c } = await cartApi.removeItem(id);
      setCart(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  }

  async function applyCoupon() {
    setCouponMsg(null);
    try {
      await cartApi.applyCoupon(coupon);
      setCouponMsg("Cupón aplicado");
      await load();
    } catch (e) {
      setCouponMsg(e instanceof Error ? e.message : "Cupón inválido");
    }
  }

  if (loading) {
    return <div className="max-w-4xl mx-auto px-4 py-16 text-center text-[#A79B85]">Cargando carrito…</div>;
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <CanelitoSticker name="a-comprar" size={128} motion="float" className="mx-auto mb-3" />
        <h1 className="text-xl font-bold text-[#302D24]">Tu pedido está vacío</h1>
        <p className="text-[#6E675A] mt-2">Explora el catálogo y agrega productos.</p>
        <Link
          href="/productos"
          className="inline-flex mt-6 rounded-xl bg-[#9A4A20] text-white px-6 py-3 text-sm font-semibold hover:bg-[#7A3A18]"
        >
          Ver productos
        </Link>
      </div>
    );
  }

  // Agrupar visualmente por puesto.
  const byStall = cart.items.reduce<Record<string, typeof cart.items>>((acc, i) => {
    const key = `${i.stall.id}`;
    (acc[key] ??= []).push(i);
    return acc;
  }, {});

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-[#302D24] mb-6">Tu pedido</h1>
      {error && <p className="mb-4 text-sm text-[#96281B]">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {Object.entries(byStall).map(([stallId, items]) => (
            <div key={stallId} className="bg-white rounded-2xl border border-[#E4D8C3] overflow-hidden">
              <div className="px-4 py-3 bg-[#F7F0E4] border-b border-[#EFE3C9]">
                <p className="text-sm font-semibold text-[#302D24]">
                  Puesto {items[0].stall.number} — {items[0].stall.name}
                </p>
              </div>
              <ul className="divide-y divide-[#EFE3C9]">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center gap-4 p-4">
                    <div className="w-14 h-14 rounded-xl bg-[#EFE3C9] flex items-center justify-center shrink-0 overflow-hidden">
                      {i.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={i.imageUrl} alt={i.name} className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-xl">🛒</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-[#302D24] truncate">{i.name}</p>
                      {i.variantName && <p className="text-xs text-[#6E675A]">{i.variantName}</p>}
                      <p className="text-sm text-[#6E675A]">
                        {fmtMXN(i.unitPrice)} {isWeighed(i.saleUnit) ? `/${unitShort(i.saleUnit)}` : "c/u"}
                      </p>
                    </div>
                    <div className="flex items-center rounded-lg border border-[#E4D8C3]">
                      <button onClick={() => changeQty(i.id, roundQty(i.quantity - qtyStep(i.saleUnit)))} className="p-2 text-[#6E675A] hover:text-[#3E3A30]" aria-label="Menos">
                        <Minus size={14} />
                      </button>
                      <span className={`${isWeighed(i.saleUnit) ? "w-20" : "w-8"} text-center text-sm font-semibold tabular-nums`}>
                        {isWeighed(i.saleUnit) ? formatQty(i.quantity, i.saleUnit) : i.quantity}
                      </span>
                      <button onClick={() => changeQty(i.id, roundQty(i.quantity + qtyStep(i.saleUnit)))} className="p-2 text-[#6E675A] hover:text-[#3E3A30]" aria-label="Más">
                        <Plus size={14} />
                      </button>
                    </div>
                    <p className="w-20 text-right font-semibold text-[#302D24]">{fmtMXN(i.total)}</p>
                    <button onClick={() => remove(i.id)} className="p-2 text-[#A79B85] hover:text-[#96281B]" aria-label="Quitar">
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Resumen */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E4D8C3] p-5">
            <h2 className="font-bold text-[#302D24] mb-4">Resumen</h2>
            <div className="flex justify-between text-sm text-[#5C564A] mb-1">
              <span>Subtotal</span>
              <span>{fmtMXN(cart.subtotal)}</span>
            </div>
            {cart.couponCode && (
              <div className="flex justify-between text-sm text-[#9A4A20] mb-1">
                <span>Cupón {cart.couponCode}</span>
                <button
                  onClick={async () => { await cartApi.removeCoupon(); await load(); }}
                  className="text-xs text-[#A79B85] hover:text-[#96281B]"
                >
                  quitar
                </button>
              </div>
            )}
            <div className="border-t border-[#EFE3C9] mt-3 pt-3 flex justify-between font-bold text-[#302D24]">
              <span>Total</span>
              <span>{fmtMXN(cart.subtotal)}</span>
            </div>
            <p className="text-xs text-[#A79B85] mt-2">El descuento del cupón se aplica al confirmar.</p>

            <div className="mt-4 flex gap-2">
              <input
                value={coupon}
                onChange={(e) => setCoupon(e.target.value)}
                placeholder="Código de cupón"
                className="flex-1 rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm"
              />
              <button
                onClick={applyCoupon}
                className="rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm font-medium text-[#5C564A] hover:border-[#F3E9D7]0 flex items-center gap-1"
              >
                <Ticket size={14} /> Aplicar
              </button>
            </div>
            {couponMsg && <p className="mt-2 text-xs text-[#6E675A]">{couponMsg}</p>}

            <Link
              href="/checkout"
              className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#9A4A20] text-white py-3 text-sm font-semibold hover:bg-[#7A3A18] transition-colors"
            >
              Ir a pagar <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
