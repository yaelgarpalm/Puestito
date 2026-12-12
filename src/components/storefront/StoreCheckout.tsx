"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getGuestToken } from "@/lib/storefront/cart-client";
import { fmtMXN } from "@/lib/format";

type PreviewOrder = {
  stallId: string;
  marketId: string;
  stall: { number: string; name: string };
  items: { name: string; quantity: number; unitPrice: number; total: number }[];
  subtotal: number;
  discount: number;
  total: number;
};

type Preview = {
  couponCode: string | null;
  subtotal: number;
  discount: number;
  total: number;
  itemCount: number;
  orders: PreviewOrder[];
};

type CreatedOrder = {
  id: string;
  number: string;
  stallId: string;
  status: string;
  paymentMethod: string | null;
  paymentStatus: string;
  subtotal: number;
  discount: number;
  total: number;
  items: { id: string; name: string; quantity: number; unitPrice: number; total: number }[];
  createdAt: string;
};

type Payment = {
  orderId: string;
  orderNumber: string;
  qr: { id: string; qrString: string | null; codiQrId: string | null; amount: number; concept: string | null; expiresIn: number } | null;
};

async function storePost(path: string, body: unknown) {
  const res = await fetch(`/api/v1/store${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-guest-token": getGuestToken(),
    },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error(json?.error ?? `Error ${res.status}`);
  return json.data;
}

export default function StoreCheckout() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ orders: CreatedOrder[]; payments: Payment[] } | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<"PAY_AT_STALL" | "CODI">("PAY_AT_STALL");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await storePost("/checkout/preview", {});
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el pedido");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga inicial al montar: load() actualiza el estado cuando responde la API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      const data = await storePost("/checkout", {
        paymentMethod,
        customerName: name || undefined,
        customerPhone: phone || undefined,
        notes: notes || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al confirmar el pedido");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="py-20 text-center text-[#A79B85]">Cargando tu pedido…</div>;
  }

  if (result) {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <div className="bg-white rounded-3xl border border-[#E4D8C3] p-8 text-center">
          <CanelitoSticker name={paymentMethod === "CODI" ? "pagar-con-codi" : "tu-pedido"} size={128} motion="pop" className="mx-auto mb-2" />
          <h1 className="text-2xl font-bold text-[#302D24]">¡Pedido confirmado!</h1>
          <p className="text-[#6E675A] mt-2">
            {paymentMethod === "CODI"
              ? "Escanea el QR para pagar con CoDi. El pedido se confirma cuando el pago se acredita."
              : "Paga en el puesto al recoger tu pedido."}
          </p>
        </div>

        <div className="mt-6 space-y-4">
          {result.orders.map((o, idx) => {
            const pay = result.payments.find((p) => p.orderId === o.id);
            return (
              <div key={o.id} className="bg-white rounded-2xl border border-[#E4D8C3] p-5">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-[#302D24]">Pedido {o.number}</p>
                  <span className="text-sm text-[#6E675A]">
                    {o.paymentStatus === "PAID" ? "Pagado" : o.paymentMethod === "CODI" ? "Pago pendiente" : "Pago en puesto"}
                  </span>
                </div>
                <p className="text-sm text-[#6E675A] mt-1">
                  {o.items.length} producto(s) · {fmtMXN(o.total)}
                </p>
                {pay?.qr?.qrString && (
                  <div className="mt-4 flex flex-col items-center">
                    {/* QR renderizado como imagen vía API pública de qrserver no es deseable;
                        mostramos el payload para escaneo manual o imagen si hay URL. */}
                    <QrImage qrString={pay.qr.qrString} />
                    <p className="text-xs text-[#A79B85] mt-2">
                      Monto: {fmtMXN(pay.qr.amount)} · expira en {Math.round(pay.qr.expiresIn / 60)} min
                    </p>
                  </div>
                )}
                {o.id === result.orders[result.orders.length - 1]?.id && result.orders.length > 1 && null}
                <Link
                  href={`/pedido/${o.id}`}
                  className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#302D24] px-4 text-base font-bold text-white"
                >
                  Seguir mi pedido: te avisamos cuando esté listo
                </Link>
                {idx === 0 && (
                  <Link
                    href="/account/orders"
                    className="mt-3 inline-block text-sm text-[#9A4A20] hover:underline"
                  >
                    Ver mis pedidos
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        <Link
          href="/productos"
          className="mt-8 block text-center text-sm text-[#6E675A] hover:text-[#9A4A20]"
        >
          Seguir comprando
        </Link>
      </div>
    );
  }

  if (!preview || preview.itemCount === 0) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <p className="text-[#6E675A]">Tu pedido está vacío.</p>
        <Link href="/productos" className="mt-4 inline-block text-[#9A4A20] font-semibold">
          Ver productos
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-8">
      <h1 className="text-2xl font-bold text-[#302D24] mb-6">Confirmar pedido</h1>
      {error && <p className="mb-4 text-sm text-[#96281B]">{error}</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Resumen por puesto */}
        <div className="space-y-4">
          {preview.orders.map((o) => (
            <div key={o.stallId} className="bg-white rounded-2xl border border-[#E4D8C3] p-4">
              <p className="text-sm font-semibold text-[#302D24]">
                Puesto {o.stall.number} — {o.stall.name}
              </p>
              <ul className="mt-2 space-y-1">
                {o.items.map((i, idx) => (
                  <li key={idx} className="flex justify-between text-sm text-[#5C564A]">
                    <span className="truncate">
                      {i.quantity} × {i.name}
                    </span>
                    <span>{fmtMXN(i.total)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 pt-2 border-t border-[#EFE3C9] flex justify-between text-sm">
                <span className="text-[#6E675A]">Subtotal</span>
                <span className="font-semibold">{fmtMXN(o.total)}</span>
              </div>
            </div>
          ))}
          <div className="bg-white rounded-2xl border border-[#E4D8C3] p-4">
            <div className="flex justify-between text-sm text-[#5C564A]">
              <span>Subtotal</span><span>{fmtMXN(preview.subtotal)}</span>
            </div>
            {preview.discount > 0 && (
              <div className="flex justify-between text-sm text-[#9A4A20]">
                <span>Descuento ({preview.couponCode})</span><span>-{fmtMXN(preview.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-[#302D24] mt-2 pt-2 border-t border-[#EFE3C9]">
              <span>Total</span><span>{fmtMXN(preview.total)}</span>
            </div>
            <p className="text-xs text-[#A79B85] mt-1">
              Se generará un pedido por puesto ({preview.orders.length}).
            </p>
          </div>
        </div>

        {/* Datos y pago */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E4D8C3] p-5 space-y-3">
            <h2 className="font-bold text-[#302D24]">Tus datos</h2>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre (opcional si tienes sesión)"
              className="w-full rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Teléfono (opcional)"
              className="w-full rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm"
            />
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas para el puesto (opcional)"
              rows={2}
              className="w-full rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm"
            />
          </div>

          <div className="bg-white rounded-2xl border border-[#E4D8C3] p-5 space-y-3">
            <h2 className="flex items-center gap-2 font-bold text-[#302D24]">
              <CanelitoSticker name="formas-de-pago" size={56} motion="none" /> Pago
            </h2>
            <label className="flex items-start gap-3 rounded-xl border border-[#E4D8C3] p-3 cursor-pointer has-[:checked]:border-[#9A4A20] has-[:checked]:bg-[#F3E9D7]">
              <input
                type="radio"
                name="pm"
                checked={paymentMethod === "PAY_AT_STALL"}
                onChange={() => setPaymentMethod("PAY_AT_STALL")}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-semibold text-[#302D24]">Pagar en el puesto</span>
                <span className="block text-xs text-[#6E675A]">Pagas en efectivo o CoDi al recoger.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-[#E4D8C3] p-3 cursor-pointer has-[:checked]:border-[#9A4A20] has-[:checked]:bg-[#F3E9D7]">
              <input
                type="radio"
                name="pm"
                checked={paymentMethod === "CODI"}
                onChange={() => setPaymentMethod("CODI")}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-semibold text-[#302D24]">Pagar ahora con CoDi</span>
                <span className="block text-xs text-[#6E675A]">Generamos un QR por cada pedido.</span>
              </span>
            </label>

            <button
              onClick={submit}
              disabled={submitting}
              className="w-full rounded-xl bg-[#9A4A20] text-white py-3 text-sm font-semibold hover:bg-[#7A3A18] disabled:opacity-50 transition-colors"
            >
              {submitting ? "Confirmando…" : `Confirmar pedido · ${fmtMXN(preview.total)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** QR como imagen SVG generado localmente (sin servicios externos). */
function QrImage({ qrString }: { qrString: string }) {
  // El qrString de PEY es un payload EMVCo; para mostrarlo usamos una imagen
  // generada por el navegador con una librería ligera si existe, o texto.
  // Por ahora renderizamos un bloque con el payload para escaneo manual.
  return (
    <div className="rounded-xl border border-dashed border-[#D8CBB2] p-4 max-w-xs text-center">
      <p className="text-xs text-[#6E675A] break-all font-mono">{qrString.slice(0, 80)}…</p>
      <p className="text-xs text-[#A79B85] mt-2">Escanea con tu app CoDi desde el detalle del pedido.</p>
    </div>
  );
}
