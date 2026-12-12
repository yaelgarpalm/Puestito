"use client";

import { CanelitoToast } from "@/components/puestito/canelito-sticker";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cartApi } from "@/lib/storefront/cart-client";

export default function AddToCartButton({
  productId,
  inStock,
  variants,
}: {
  productId: string;
  inStock: boolean;
  variants: { id: string; name: string; price: number }[];
}) {
  const router = useRouter();
  const [variantId, setVariantId] = useState<string | null>(variants[0]?.id ?? null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  async function add() {
    setLoading(true);
    setError(null);
    try {
      await cartApi.addItem(productId, variantId, qty);
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo agregar");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {variants.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setVariantId(v.id)}
              className={`rounded-xl border px-3 py-2 text-sm ${
                variantId === v.id
                  ? "border-[#9A4A20] bg-[#F3E9D7] text-[#7A3A18] font-semibold"
                  : "border-[#E4D8C3] text-[#5C564A] hover:border-[#D8CBB2]"
              }`}
            >
              {v.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-xl border border-[#D8CBB2]">
          <button
            type="button"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            className="px-3 py-2 text-[#6E675A] hover:text-[#3E3A30]"
            aria-label="Menos"
          >
            −
          </button>
          <span className="w-10 text-center text-sm font-semibold">{qty}</span>
          <button
            type="button"
            onClick={() => setQty((q) => Math.min(999, q + 1))}
            className="px-3 py-2 text-[#6E675A] hover:text-[#3E3A30]"
            aria-label="Más"
          >
            +
          </button>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={!inStock || loading}
          className="flex-1 rounded-xl bg-[#9A4A20] text-white py-3 text-sm font-semibold hover:bg-[#7A3A18] disabled:opacity-50 transition-colors"
        >
          {loading ? "Agregando…" : added ? "✓ Agregado" : "Agregar al pedido"}
        </button>
      </div>
      {error && <p className="text-sm text-[#96281B]">{error}</p>}
      <CanelitoToast show={added} sticker="agregado-al-carrito" text="Agregado a tu pedido" />
    </div>
  );
}
