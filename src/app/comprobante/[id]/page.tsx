import type { Metadata } from "next";
import { CheckCircle2, Clock3, ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/puestito/BrandLogo";
import { isValidReceiptToken, loadReceipt, METHOD_LABEL } from "@/lib/receipt";
import { formatQty } from "@/lib/units";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Comprobante · Puestito", robots: { index: false, follow: false } };

const fmtMXN = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "long", timeStyle: "short" });

/** Validación pública de un ticket: requiere el token firmado que trae el QR. */
export default async function ComprobantePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;
  const valid = isValidReceiptToken(id, t);
  const r = valid ? await loadReceipt(id).catch(() => null) : null;

  return (
    <main className="min-h-[100dvh] bg-[#F7F0E4] px-4 py-10 text-[#1f1d18]">
      <div className="mx-auto max-w-sm">
        <div className="mb-5 flex items-center justify-center gap-2">
          <BrandLogo size={36} />
          <span className="text-lg font-bold">Puestito</span>
        </div>

        {!r ? (
          <section className="rounded-3xl bg-white p-6 text-center shadow-sm">
            <ShieldAlert size={40} className="mx-auto text-[#A12626]" aria-hidden />
            <h1 className="mt-3 text-xl font-bold">Comprobante no válido</h1>
            <p className="mt-2 text-sm text-black/60">
              No encontramos este comprobante o el enlace está incompleto. Pide al puesto que te comparta el ticket otra vez.
            </p>
          </section>
        ) : (
          <section className="rounded-3xl bg-white p-6 shadow-sm">
            {r.status === "PAID" || r.status === "PARTIALLY_REFUNDED" ? (
              <p className="flex items-center justify-center gap-2 rounded-2xl bg-[#E6F3EC] px-3 py-2 text-sm font-bold text-[#1E7A4C]">
                <CheckCircle2 size={18} aria-hidden /> Pago verificado
              </p>
            ) : (
              <p className="flex items-center justify-center gap-2 rounded-2xl bg-[#FDF3DC] px-3 py-2 text-sm font-bold text-[#8A6410]">
                <Clock3 size={18} aria-hidden /> {r.status === "REFUNDED" ? "Venta reembolsada" : "Pago pendiente"}
              </p>
            )}
            <h1 className="mt-4 text-lg font-bold">Puesto {r.stall.number} · {r.stall.name}</h1>
            <p className="text-sm text-black/60">{r.market.name}</p>
            <dl className="mt-4 grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-black/60">Folio</dt>
              <dd className="text-right font-semibold tabular-nums">{r.number}</dd>
              <dt className="text-black/60">Fecha</dt>
              <dd className="text-right">{fmtDate(r.paidAt ?? r.createdAt)}</dd>
              <dt className="text-black/60">Pago</dt>
              <dd className="text-right">{r.methods.map((m) => METHOD_LABEL[m] ?? m).join(" + ") || "Pendiente"}</dd>
            </dl>
            <ul className="mt-4 space-y-1.5 border-t border-dashed border-black/15 pt-4 text-sm">
              {r.items.map((i, idx) => (
                <li key={idx} className="flex justify-between gap-3">
                  <span>
                    <span className="text-black/60 tabular-nums">{formatQty(i.quantity, i.unit ?? undefined)} ×</span> {i.name}
                  </span>
                  <span className="font-semibold tabular-nums">{fmtMXN(i.total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-baseline justify-between border-t-2 border-black pt-3">
              <span className="font-bold">Total</span>
              <span className="text-2xl font-extrabold tabular-nums">{fmtMXN(r.total)}</span>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
