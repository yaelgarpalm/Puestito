"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useState } from "react";
import { CloudUpload, RefreshCw, TriangleAlert, WifiOff, X } from "lucide-react";
import { useOfflineSales } from "@/lib/offline-sales-client";
import { discardSale, retrySale, type OfflineSale } from "@/lib/offline-sales";
import { fmtMXN } from "@/components/puestito/ui";

const store = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => localStorage.setItem(k, v),
};

/**
 * Aviso permanente del estado de la red y de las ventas por subir.
 * Se monta una sola vez en el panel del vendedor; también hace la subida automática.
 */
export default function OfflineStatus({ compact = false }: { compact?: boolean }) {
  const { online, pending, review, synced, syncing, syncNow } = useOfflineSales();
  const [open, setOpen] = useState(false);
  const changed = synced.filter((s) => s.priceChanged).slice(0, 3);

  if (online && !pending.length && !review.length && !changed.length) return null;

  const label = !online
    ? pending.length
      ? `Sin conexión: tus ventas se guardan y se suben solas · ${pending.length} por subir`
      : "Sin conexión: tus ventas en efectivo se guardan y se suben solas"
    : syncing
      ? `Subiendo ${pending.length} ${pending.length === 1 ? "venta" : "ventas"}…`
      : pending.length
        ? `${pending.length} ${pending.length === 1 ? "venta" : "ventas"} por subir`
        : review.length
          ? `${review.length} ${review.length === 1 ? "venta necesita" : "ventas necesitan"} revisión`
          : "Algunas ventas se subieron con otro precio";

  const tone = !online ? "bg-[#302D24] text-white" : review.length || changed.length ? "bg-[#FFF1D6] text-[#5C3B00] border-2 border-[#D99D48]" : "bg-[#E6F3EC] text-[#14532D]";

  return (
    <div role="status" aria-live="polite" className={compact ? "" : "mb-4"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-base font-semibold ${tone}`}
      >
        {!online ? <WifiOff size={22} aria-hidden /> : review.length || changed.length ? <TriangleAlert size={22} aria-hidden /> : syncing ? <RefreshCw size={22} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <CloudUpload size={22} aria-hidden />}
        <span className="flex-1">{label}</span>
      </button>

      {open && (
        <div className="mt-2 space-y-2 rounded-2xl border-2 border-[#E4D8C3] bg-white p-4 text-base text-[#302D24]">
          {!online && <CanelitoSticker name="sin-internet" size={88} motion="wiggle" className="mx-auto" />}
          {pending.length > 0 && (
            <p>
              Tienes {pending.length} {pending.length === 1 ? "venta guardada" : "ventas guardadas"} en este teléfono. Se suben solas cuando
              vuelva la señal; no las borres ni cierres sesión.
            </p>
          )}
          {online && pending.length > 0 && (
            <button type="button" onClick={() => void syncNow()} className="min-h-14 w-full rounded-2xl bg-[#B75D29] px-4 text-lg font-bold text-white">
              Subir ahora
            </button>
          )}
          {review.map((r) => (
            <ReviewRow key={r.id} sale={r} />
          ))}
          {changed.map((c) => (
            <p key={c.id} className="rounded-xl bg-[#FFF1D6] p-3">
              La venta {c.number} se registró en {fmtMXN(Number(c.total))} y no en {fmtMXN(c.clientTotalCents / 100)}: el precio cambió en tu
              catálogo mientras no había señal. Si cobraste otra cantidad, ajústalo en tu corte de caja.
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewRow({ sale }: { sale: OfflineSale }) {
  return (
    <div className="rounded-xl bg-[#FBEAEA] p-3 text-[#7A1F1F]">
      <p className="font-semibold">
        Venta de {fmtMXN(sale.clientTotalCents / 100)} ({new Date(sale.occurredAt).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" })})
      </p>
      <p>No se pudo subir: {sale.lastError}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            retrySale(store, sale.id);
            window.dispatchEvent(new Event("puestito:offline-sales-changed"));
          }}
          className="min-h-14 rounded-xl bg-[#302D24] font-bold text-white"
        >
          Intentar otra vez
        </button>
        <button
          type="button"
          onClick={() => {
            if (!window.confirm("¿Borrar esta venta del teléfono? Ya no se subirá.")) return;
            discardSale(store, sale.id);
            window.dispatchEvent(new Event("puestito:offline-sales-changed"));
          }}
          className="inline-flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 border-[#7A1F1F] font-bold"
        >
          <X size={18} aria-hidden /> Borrar
        </button>
      </div>
    </div>
  );
}
