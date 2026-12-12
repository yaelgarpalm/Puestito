"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, CloudUpload, CreditCard, Landmark, QrCode, Zap } from "lucide-react";
import { Card, Spinner, fmtMXN, Badge } from "@/components/puestito/ui";
import DailySummary, { type DailySummaryData } from "@/components/puestito/daily-summary";
import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { PAYMENT_CONFIRMED_EVENT } from "@/lib/payment-alert";
import { useOfflineSales } from "@/lib/offline-sales-client";
import { QUICK_CHARGE_PATH } from "@/components/puestito/StaffShell";

interface DashboardData {
  stalls: { id: string; number: string; name: string; status: string }[];
  today: { total: string; count: number; codi: string; cash: string; mixed: string; card?: string } | null;
  restricted?: boolean;
  yesterday?: { total: string; count: number; sameTime?: string };
  hourly?: DailySummaryData["hourly"];
  topProduct?: DailySummaryData["topProduct"];
  openSession?: { id: string; openingFloat: string } | null;
  recentSales?: {
    id: string;
    number: string;
    total: string;
    status: string;
    createdAt: string;
    stall: { number: string };
  }[];
}

/** "Hoy": lo que el vendedor necesita de un vistazo, con Cobrar siempre arriba. */
export default function HoyPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [stallId, setStallId] = useState("");
  const [error, setError] = useState("");
  const [hasClabe, setHasClabe] = useState<boolean | null>(null);
  const offline = useOfflineSales(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch(`/api/v1/dashboard${stallId ? `?stallId=${stallId}` : ""}`);
        const json = await res.json();
        if (!alive) return;
        if (json.ok) {
          setData(json.data);
          setError("");
          if (!stallId && json.data.stalls.length === 1) setStallId(json.data.stalls[0].id);
        } else setError(json.error ?? "No pudimos cargar tu día");
      } catch {
        if (alive) setError("Sin señal: tus cifras se actualizan cuando vuelva la red. Puedes seguir cobrando.");
      }
    }
    void load();
    const t = setInterval(() => void load(), 30_000);
    const onPaid = () => setTimeout(() => void load(), 1200);
    window.addEventListener(PAYMENT_CONFIRMED_EVENT, onPaid);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener(PAYMENT_CONFIRMED_EVENT, onPaid);
    };
  }, [stallId]);

  useEffect(() => {
    if (!stallId || data?.restricted) return;
    fetch(`/api/v1/stalls/${stallId}/bank-account`)
      .then((r) => r.json())
      .then((j: { ok: boolean; data?: { accounts: unknown[] } }) => setHasClabe(j.ok ? (j.data?.accounts.length ?? 0) > 0 : null))
      .catch(() => setHasClabe(null));
  }, [stallId, data?.restricted]);

  const stall = data?.stalls.find((s) => s.id === stallId) ?? data?.stalls[0];
  const today = data?.today;
  const pendingCount = offline.pending.length + offline.review.length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#302D24]">Hoy</h1>
          {stall && <p className="truncate text-lg text-[#3D392F]">Puesto {stall.number} · {stall.name}</p>}
        </div>
        {data && data.stalls.length > 1 && (
          <select
            aria-label="Seleccionar puesto"
            className="min-h-12 rounded-xl border-2 border-[#302D24]/25 bg-white px-3 text-base"
            value={stallId}
            onChange={(e) => setStallId(e.target.value)}
          >
            {data.stalls.map((s) => (
              <option key={s.id} value={s.id}>
                Puesto {s.number}
              </option>
            ))}
          </select>
        )}
      </header>

      {/* Acción principal: siempre primero, aunque no haya red ni datos. */}
      <Link
        href={QUICK_CHARGE_PATH}
        className="puestito-touch puestito-focus flex min-h-24 items-center justify-between gap-3 rounded-3xl bg-[#B75D29] px-6 text-white shadow-[0_10px_24px_rgba(183,93,41,0.35)] transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
      >
        <span className="flex items-center gap-4">
          <Zap size={34} aria-hidden />
          <span>
            <span className="block text-3xl font-extrabold">Cobrar</span>
            <span className="block text-lg">CoDi o efectivo</span>
          </span>
        </span>
        <ArrowRight size={30} aria-hidden />
      </Link>

      {pendingCount > 0 && (
        <p role="status" className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-[#D99D48] bg-[#FFF1D6] px-4 text-lg font-bold text-[#5C3B00]">
          <CloudUpload size={24} aria-hidden />
          {pendingCount === 1 ? "1 venta por subir" : `${pendingCount} ventas por subir`}
          {offline.review.length > 0 && " · revisa el aviso de arriba"}
        </p>
      )}

      {error && <p role="alert" className="rounded-2xl bg-[#FFF1D6] p-4 text-lg font-semibold text-[#5C3B00]">{error}</p>}
      {!data && !error && <Spinner label="Cargando tu día…" />}

      {data && data.stalls.length === 0 && (
        <CanelitoTip title="Todavía no tienes puesto" sticker="buscando">Pide a tu administrador de mercado que te vincule, o registra tu puesto desde el inicio.</CanelitoTip>
      )}

      {data?.restricted && (
        <CanelitoTip title="Listo para cobrar" sticker="listo" motion="pop">Los totales del día solo los ve el dueño del puesto. Tú cobra tranquilo: cada venta queda registrada.</CanelitoTip>
      )}

      {today && (
        <>
          <Card className="p-5">
            <p className="text-lg font-semibold text-[#3D392F]">Llevas vendido</p>
            <p className="text-5xl font-extrabold tabular-nums tracking-tight text-[#302D24]">{fmtMXN(today.total)}</p>
            <p className="mt-1 text-lg text-[#3D392F]">{today.count === 1 ? "1 venta" : `${today.count} ventas`}</p>

            <dl className="mt-4 grid grid-cols-3 gap-2">
              <MethodTile icon={<Banknote size={22} aria-hidden />} label="Efectivo" value={Number(today.cash) + Number(today.mixed)} />
              <MethodTile icon={<QrCode size={22} aria-hidden />} label="CoDi" value={Number(today.codi)} />
              <MethodTile icon={<CreditCard size={22} aria-hidden />} label="Tarjeta" value={Number(today.card ?? 0)} />
            </dl>
          </Card>

          {today.count === 0 && (
            <CanelitoTip title="Tu primera venta del día te espera" sticker="pago-facil">Toca Cobrar, escribe el monto y listo. Aquí verás cuánto llevas.</CanelitoTip>
          )}

          {hasClabe === false && (
            <Link href="/puesto/primer-cobro" className="puestito-focus flex min-h-16 items-center gap-3 rounded-2xl border-2 border-[#302D24] bg-white p-4 text-lg font-bold text-[#302D24]">
              <Landmark size={26} aria-hidden />
              <span className="flex-1">Agrega tu CLABE para recibir los pagos CoDi en tu banco</span>
              <ArrowRight size={22} aria-hidden />
            </Link>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Link href="/puesto/caja" className="puestito-focus flex min-h-16 items-center justify-center rounded-2xl border-2 border-[#302D24]/30 bg-white text-lg font-bold">
              {data.openSession ? "Hacer corte" : "Abrir caja"}
            </Link>
            <Link href="/puesto/qr" className="puestito-focus flex min-h-16 items-center justify-center rounded-2xl border-2 border-[#302D24]/30 bg-white text-lg font-bold">
              QR del puesto
            </Link>
          </div>

          {data.recentSales && data.recentSales.length > 0 && (
            <Card>
              <div className="flex items-center justify-between border-b-2 border-[#EFE3C9] px-5 py-3">
                <h2 className="text-xl font-extrabold text-[#302D24]">Últimas ventas</h2>
                <Link href="/puesto/ventas" className="puestito-focus inline-flex min-h-12 items-center gap-1 text-lg font-bold text-[#8A4219]">
                  Ver todas <ArrowRight size={18} aria-hidden />
                </Link>
              </div>
              <ul className="divide-y-2 divide-[#EFE3C9]">
                {data.recentSales.slice(0, 5).map((s) => (
                  <li key={s.id}>
                    <Link href={`/puesto/ventas/${s.id}`} className="puestito-focus flex min-h-14 items-center justify-between gap-3 px-5 py-2">
                      <span className="text-lg">{new Date(s.createdAt).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}</span>
                      <span className="flex items-center gap-2">
                        {s.status !== "PAID" && <Badge tone={s.status === "PENDING_PAYMENT" ? "yellow" : "neutral"}>{s.status === "PENDING_PAYMENT" ? "Esperando pago" : "Otra"}</Badge>}
                        <span className="text-lg font-extrabold tabular-nums">{fmtMXN(s.total)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* El detalle (comparación y horas) va al final: primero lo esencial. */}
          {today.count > 0 && data.yesterday && (
            <details className="rounded-2xl border-2 border-[#E4D3B3] bg-white">
              <summary className="puestito-focus flex min-h-14 cursor-pointer items-center px-5 text-lg font-bold">Ver más detalle del día</summary>
              <div className="p-3">
                <DailySummary today={today} yesterday={data.yesterday} hourly={data.hourly} topProduct={data.topProduct} cashOpen={!!data.openSession} />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function MethodTile({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-[#F7F0E4] p-3">
      <dt className="flex items-center gap-1 text-base font-bold text-[#3D392F]">
        {icon} {label}
      </dt>
      <dd className="mt-1 text-xl font-extrabold tabular-nums text-[#302D24]">{fmtMXN(value)}</dd>
    </div>
  );
}
