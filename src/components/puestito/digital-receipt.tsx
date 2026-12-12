"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCode } from "react-qr-code";
import { Copy, Printer, Send, Share2, X } from "lucide-react";
import { apiFetch } from "@/lib/fetch";
import { fmtMXN } from "@/components/puestito/ui";
import { BrandLogo } from "@/components/puestito/BrandLogo";
import { formatQty } from "@/lib/units";

export interface ReceiptData {
  saleId: string;
  number: string;
  status: string;
  createdAt: string;
  paidAt: string | null;
  stall: { number: string; name: string };
  market: { name: string };
  items: { name: string; quantity: number; unit: string | null; unitPrice: number; total: number }[];
  total: number;
  methods: string[];
}

const METHOD: Record<string, string> = { CODI: "CoDi", CASH: "Efectivo", MIXED: "Mixto", CARD: "Tarjeta", OTHER: "Otro", DEMO: "Demostración" };

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" });

export function receiptText(r: ReceiptData, verifyUrl: string | null): string {
  return [
    `Puestito · Puesto ${r.stall.number} ${r.stall.name}`,
    r.market.name,
    `Folio: ${r.number}`,
    fmtDate(r.paidAt ?? r.createdAt),
    "",
    ...r.items.map((i) => `• ${formatQty(i.quantity, i.unit ?? undefined)} × ${i.name}: ${fmtMXN(i.total)}`),
    "",
    `TOTAL: ${fmtMXN(r.total)}`,
    `Pago: ${r.methods.map((m) => METHOD[m] ?? m).join(" + ") || "Pendiente"}`,
    ...(verifyUrl ? ["", `Comprobante: ${verifyUrl}`] : []),
    "Gracias por su compra.",
  ].join("\n");
}

/** Enlace de WhatsApp con el ticket listo, para mandarlo en un solo toque al terminar de cobrar. */
export function useWhatsAppReceiptHref(saleId: string | null): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    if (!saleId) return;
    let alive = true;
    apiFetch(`/api/v1/sales/${saleId}/receipt`)
      .then((r) => r.json())
      .then((j: { ok: boolean; data?: { receipt: ReceiptData; verifyPath: string | null } }) => {
        if (!alive || !j.ok || !j.data) return;
        const url = j.data.verifyPath ? `${window.location.origin}${j.data.verifyPath}` : null;
        setHref(`https://wa.me/?text=${encodeURIComponent(receiptText(j.data.receipt, url))}`);
      })
      .catch(() => {});
    return () => {
      alive = false;
      setHref(null);
    };
  }, [saleId]);
  return saleId ? href : null;
}

/**
 * Ticket digital de una venta: se puede compartir, copiar o imprimir.
 * `modal` lo muestra encima del punto de venta; `page` para /puesto/ventas/[id].
 */
export default function DigitalReceipt({
  saleId,
  variant = "modal",
  onClose,
}: {
  saleId: string;
  variant?: "modal" | "page";
  onClose?: () => void;
}) {
  const [data, setData] = useState<{ receipt: ReceiptData; verifyPath: string | null } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/v1/sales/${saleId}/receipt`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.ok) setData(j.data);
        else setError(j.error ?? "No se pudo cargar el ticket");
      })
      .catch(() => alive && setError("No se pudo cargar el ticket. Revisa tu conexión."));
    return () => {
      alive = false;
    };
  }, [saleId]);

  useEffect(() => {
    if (variant !== "modal" || !onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant, onClose]);

  const verifyUrl = useMemo(
    () => (data?.verifyPath && typeof window !== "undefined" ? `${window.location.origin}${data.verifyPath}` : null),
    [data],
  );
  const text = data ? receiptText(data.receipt, verifyUrl) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("No se pudo copiar. Selecciona el texto manualmente.");
    }
  }

  const r = data?.receipt;
  const ticket = (
    <article className="ticket-print mx-auto w-full max-w-sm rounded-3xl bg-white p-6 text-[#1f1d18] shadow-[0_24px_60px_-30px_rgb(0_0_0/0.45)] print:max-w-none print:rounded-none print:p-0 print:shadow-none">
      {!r ? (
        <div className="py-16 text-center text-base text-[#3D392F]" role="status">
          {error || "Preparando ticket…"}
        </div>
      ) : (
        <>
          <header className="flex items-center gap-3 border-b border-dashed border-black/15 pb-4">
            <BrandLogo size={40} />
            <div className="min-w-0">
              <p className="truncate text-lg font-bold">Puesto {r.stall.number} · {r.stall.name}</p>
              <p className="truncate text-base text-black/80">{r.market.name}</p>
            </div>
          </header>

          <dl className="mt-4 grid grid-cols-2 gap-y-1 text-base">
            <dt className="text-black/80">Folio</dt>
            <dd className="text-right font-semibold tabular-nums">{r.number}</dd>
            <dt className="text-black/80">Fecha</dt>
            <dd className="text-right tabular-nums">{fmtDate(r.paidAt ?? r.createdAt)}</dd>
            <dt className="text-black/80">Pago</dt>
            <dd className="text-right">
              {r.methods.length ? r.methods.map((m) => METHOD[m] ?? m).join(" + ") : "Pendiente"}
            </dd>
          </dl>

          <ul className="mt-4 space-y-1.5 border-t border-dashed border-black/15 pt-4 text-base">
            {r.items.map((i, idx) => (
              <li key={idx} className="flex justify-between gap-3">
                <span className="min-w-0">
                  <span className="tabular-nums text-black/80">{formatQty(i.quantity, i.unit ?? undefined)} ×</span> {i.name}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{fmtMXN(i.total)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-baseline justify-between border-t-2 border-black pt-3">
            <span className="text-base font-bold">Total pagado</span>
            <span className="font-display text-3xl font-extrabold tracking-[-0.03em] tabular-nums">{fmtMXN(r.total)}</span>
          </div>

          {verifyUrl && (
            <div className="mt-5 flex items-center gap-4 rounded-2xl bg-black/[0.03] p-3">
              <QRCode value={verifyUrl} size={88} aria-label="QR para validar este comprobante" />
              <p className="text-base leading-relaxed text-black/80">
                Escanea para validar este comprobante en Puestito.
              </p>
            </div>
          )}
          <p className="mt-4 text-center text-base text-black/50">Gracias por su compra</p>
        </>
      )}
    </article>
  );

  const actions = r && (
    <div className="mx-auto mt-4 grid w-full max-w-sm grid-cols-2 gap-2 print:hidden">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Compartir ticket por WhatsApp"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#1E7A4C] px-3 text-base font-bold text-white hover:bg-[#17603C]"
      >
        <Share2 size={17} aria-hidden /> WhatsApp
      </a>
      <a
        href={`https://t.me/share/url?url=${encodeURIComponent(verifyUrl ?? "")}&text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Compartir ticket por Telegram"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#1F6FA8] px-3 text-base font-bold text-white hover:bg-[#185A89]"
      >
        <Send size={17} aria-hidden /> Telegram
      </a>
      <button
        type="button"
        onClick={copy}
        aria-label="Copiar el texto del ticket"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-black/15 bg-white px-3 text-base font-bold text-[#1f1d18] hover:bg-black/5"
      >
        <Copy size={17} aria-hidden /> {copied ? "Copiado ✓" : "Copiar texto"}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        aria-label="Imprimir el ticket"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-black/15 bg-white px-3 text-base font-bold text-[#1f1d18] hover:bg-black/5"
      >
        <Printer size={17} aria-hidden /> Imprimir
      </button>
      {error && data && <p role="alert" className="col-span-2 text-center text-base text-[#A12626]">{error}</p>}
    </div>
  );

  if (variant === "page") {
    return (
      <div>
        {ticket}
        {actions}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ticket digital"
      className="ticket-modal fixed inset-0 z-[2500] overflow-y-auto bg-[#1f1d18]/70 px-4 py-6 backdrop-blur-sm print:static print:bg-white print:p-0"
    >
      <div className="mx-auto flex max-w-sm justify-end print:hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ticket"
          className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-white text-[#1f1d18] shadow hover:bg-[#F7F0E4]"
        >
          <X size={20} aria-hidden />
        </button>
      </div>
      {ticket}
      {actions}
    </div>
  );
}
