"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { QRCode } from "react-qr-code";
import { ArrowLeft, Banknote, Delete, QrCode, ReceiptText, Send, X } from "lucide-react";
import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { apiFetch } from "@/lib/fetch";
import { fmtMXN } from "@/components/puestito/ui";
import { notifyPaymentConfirmed } from "@/lib/payment-alert";
import DigitalReceipt, { useWhatsAppReceiptHref } from "@/components/puestito/digital-receipt";
import OfflineStatus from "@/components/puestito/offline-status";
import { cachedGet, isOffline, saveOfflineCashSale } from "@/lib/offline-sales-client";
import { MAX_AMOUNT, getPresetAmounts, getRecentAmounts, pushRecentAmount } from "@/lib/quick-amounts";
import { track } from "@/lib/analytics";
import { speak, phrases } from "@/modules/voice/client";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"] as const;
/** Si en este tiempo no llega el pago, el QR se da por vencido (PEY lo vence a los 10 min). */
const QR_TIMEOUT_MS = 10 * 60_000;
const POLL_MS = 2500;

type Stall = { id: string; number: string; name: string };
type Method = "CODI" | "CASH";
type QrPhase = "waiting" | "paid" | "expired" | "error";
type Step =
  | { kind: "amount" }
  | { kind: "creating" }
  | { kind: "qr"; phase: QrPhase; saleId: string; saleNumber: string; amount: number; qrString: string | null; startedAt: number }
  | { kind: "cash"; amount: number; saleId: string | null; saleNumber: string | null; offline: boolean };

/** Mantiene la pantalla encendida mientras se muestra el QR (donde el navegador lo permite). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () => {
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          if (cancelled) void l.release();
          else lock = l;
        })
        .catch(() => {});
    };
    acquire();
    const onVisible = () => document.visibilityState === "visible" && acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

/** "Cobrar": teclado grande, montos rápidos y QR CoDi a pantalla completa. Efectivo funciona sin señal. */
export default function CobrarRapidoPage() {
  const [stalls, setStalls] = useState<Stall[]>([]);
  const [stallId, setStallId] = useState("");
  const [input, setInput] = useState("");
  const [method, setMethod] = useState<Method>("CODI");
  const [step, setStep] = useState<Step>({ kind: "amount" });
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [presets, setPresets] = useState<number[]>([]);
  const [recents, setRecents] = useState<number[]>([]);
  const [ticketFor, setTicketFor] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const failuresRef = useRef(0);

  const amount = Number(input || "0");
  const valid = amount > 0 && amount <= MAX_AMOUNT;
  const paidSaleId = step.kind === "qr" && step.phase === "paid" ? step.saleId : step.kind === "cash" ? step.saleId : null;
  const waHref = useWhatsAppReceiptHref(paidSaleId);
  useWakeLock(step.kind === "qr" && step.phase === "waiting");

  useEffect(() => {
    void cachedGet<Stall[]>("/api/v1/dashboard", "stalls", (j) => (j.data as { stalls: Stall[] }).stalls).then(({ value }) => {
      if (!value?.length) {
        setError("No se pudo cargar tu puesto. Revisa tu conexión.");
        return;
      }
      setStalls(value);
      setStallId(value[0].id);
    });
  }, []);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) setMethod("CASH");
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!stallId) return;
    const p = getPresetAmounts();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- montos guardados en este dispositivo
    setPresets(p);
    setRecents(getRecentAmounts(stallId, p));
  }, [stallId]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  }, []);
  useEffect(() => stopPolling, [stopPolling]);

  const press = useCallback((key: (typeof KEYS)[number]) => {
    setError("");
    setInput((cur) => {
      if (key === "del") return cur.slice(0, -1);
      if (key === ".") return cur.includes(".") ? cur : (cur || "0") + ".";
      const [, dec] = cur.split(".");
      if (dec != null && dec.length >= 2) return cur;
      const next = cur === "0" ? key : cur + key;
      return Number(next) > MAX_AMOUNT ? cur : next;
    });
  }, []);

  const chargeRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (step.kind !== "amount") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) press(e.key as (typeof KEYS)[number]);
      else if (e.key === "." || e.key === ",") press(".");
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Enter") chargeRef.current();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, step.kind]);

  function remember(value: number) {
    pushRecentAmount(stallId, value);
    setRecents(getRecentAmounts(stallId, presets));
  }

  function startPolling(saleId: string, saleNumber: string, value: number, startedAt: number) {
    stopPolling();
    failuresRef.current = 0;
    pollRef.current = setInterval(async () => {
      if (Date.now() - startedAt > QR_TIMEOUT_MS) {
        stopPolling();
        track("charge_expired", { method: "CODI" });
        setStep((s) => (s.kind === "qr" && s.saleId === saleId ? { ...s, phase: "expired" } : s));
        return;
      }
      const s = await apiFetch(`/api/v1/codi/status?saleId=${saleId}`)
        .then((r) => r.json() as Promise<{ ok: boolean; data?: { isPaid: boolean; isExpired?: boolean } }>)
        .catch(() => null);
      if (!s?.ok || !s.data) {
        failuresRef.current += 1;
        if (failuresRef.current >= 4) setStep((st) => (st.kind === "qr" && st.saleId === saleId && st.phase === "waiting" ? { ...st, phase: "error" } : st));
        return;
      }
      failuresRef.current = 0;
      if (s.data.isPaid) {
        stopPolling();
        notifyPaymentConfirmed({ amount: value, saleId, saleNumber, method: "CODI" });
        track("charge_completed", { method: "CODI", seconds: Math.round((Date.now() - startedAt) / 1000) });
        setStep((st) => (st.kind === "qr" && st.saleId === saleId ? { ...st, phase: "paid" } : st));
      } else if (s.data.isExpired) {
        stopPolling();
        track("charge_expired", { method: "CODI" });
        setStep((st) => (st.kind === "qr" && st.saleId === saleId ? { ...st, phase: "expired" } : st));
      } else {
        setStep((st) => (st.kind === "qr" && st.saleId === saleId && st.phase === "error" ? { ...st, phase: "waiting" } : st));
      }
    }, POLL_MS);
  }

  async function chargeCodi(value: number, source: string) {
    const startedAt = Date.now();
    track("charge_started", { method: "CODI", source });
    setStep({ kind: "creating" });
    try {
      const saleRes = await apiFetch("/api/v1/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stallId,
          items: [{ name: "Venta rápida", quantity: 1, unitPrice: value }],
          paymentMethod: "CODI",
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const sale = await saleRes.json();
      if (!sale.ok) throw new Error(sale.error ?? "No se pudo registrar la venta");

      const qrRes = await apiFetch("/api/v1/codi/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stallId, saleId: sale.data.saleId, amount: value }),
      });
      const qr = await qrRes.json();
      if (!qr.ok) throw new Error(qr.error ?? "No se pudo generar el QR CoDi");

      remember(value);
      setStep({ kind: "qr", phase: "waiting", saleId: sale.data.saleId, saleNumber: sale.data.number, amount: value, qrString: qr.data.qr?.qrString ?? null, startedAt });
      startPolling(sale.data.saleId, sale.data.number, value, startedAt);
    } catch (e) {
      track("charge_abandoned", { method: "CODI", error: true });
      setError(e instanceof TypeError ? "No hay señal para generar el QR. Cobra en efectivo: se guarda y se sube solo." : e instanceof Error ? e.message : "No se pudo cobrar. Intenta de nuevo.");
      setStep({ kind: "amount" });
    }
  }

  async function chargeCash(value: number, source: string) {
    track("charge_started", { method: "CASH", source });
    const key = crypto.randomUUID();
    const items = [{ name: "Venta rápida", quantity: 1, unitPrice: value }];
    const saveLocal = () => {
      saveOfflineCashSale(stallId, items, key);
      remember(value);
      speak(phrases.saleCompleted(String(value)));
      track("charge_completed", { method: "CASH", offline: true });
      setStep({ kind: "cash", amount: value, saleId: null, saleNumber: null, offline: true });
    };
    if (isOffline()) return saveLocal();
    setStep({ kind: "creating" });
    try {
      const res = await apiFetch("/api/v1/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stallId, items, paymentMethod: "CASH", idempotencyKey: key, clientTotal: value }),
      });
      if (res.status >= 500) throw new TypeError("server");
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "No se pudo registrar la venta");
      remember(value);
      speak(phrases.saleCompleted(json.data.total));
      track("charge_completed", { method: "CASH", offline: false });
      setStep({ kind: "cash", amount: value, saleId: json.data.saleId, saleNumber: json.data.number, offline: false });
    } catch (e) {
      // Sin red o servidor caído: la venta se guarda con la misma clave y se sube después sin duplicarse.
      if (e instanceof TypeError) return saveLocal();
      setError(e instanceof Error ? e.message : "No se pudo registrar la venta");
      setStep({ kind: "amount" });
    }
  }

  function charge(value = amount, source = "keypad") {
    if (!(value > 0 && value <= MAX_AMOUNT) || !stallId || step.kind !== "amount") return;
    setError("");
    if (method === "CODI") void chargeCodi(value, source);
    else void chargeCash(value, source);
  }
  useEffect(() => {
    chargeRef.current = () => charge();
  });

  function reset() {
    stopPolling();
    setInput("");
    setStep({ kind: "amount" });
  }

  function cancelQr() {
    if (step.kind === "qr" && step.phase === "waiting") track("charge_abandoned", { method: "CODI" });
    reset();
  }

  const display = input ? (input.endsWith(".") ? `$${input}` : fmtMXN(amount)) : "$0";

  // ─── QR a pantalla completa ───
  if (step.kind === "qr") {
    const { phase } = step;
    return (
      <div className="flex min-h-[100dvh] flex-col bg-white text-black" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
        {phase === "paid" ? (
          <main className="flex flex-1 flex-col items-center justify-center gap-5 bg-[#1E7A4C] px-5 text-center text-white">
            <span className="grid h-40 w-40 place-items-center rounded-full bg-[#F7F0E4] shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
              <CanelitoSticker name="pago-recibido" size={128} motion="pop" priority />
            </span>
            <p className="text-3xl font-extrabold">¡Pagado!</p>
            <p className="font-display text-[clamp(3.5rem,18vw,7rem)] font-extrabold leading-none tabular-nums">{fmtMXN(step.amount)}</p>
            <p className="text-lg">Venta {step.saleNumber}</p>
            <div className="mt-4 grid w-full max-w-md gap-3">
              <button type="button" onClick={reset} className="min-h-16 rounded-2xl bg-white text-xl font-bold text-[#1E7A4C]">
                Cobrar otro
              </button>
              <ShareRow waHref={waHref} onTicket={() => setTicketFor(step.saleId)} dark />
            </div>
          </main>
        ) : (
          <main className="flex flex-1 flex-col items-center justify-between gap-3 px-4 py-4 text-center">
            <div className="w-full">
              <p className="font-display text-[clamp(3.5rem,17vw,6.5rem)] font-extrabold leading-none tracking-[-0.04em] tabular-nums">{fmtMXN(step.amount)}</p>
              <p className="mt-1 text-xl font-semibold">
                {phase === "waiting" ? "Escanea con tu app del banco" : phase === "expired" ? "Este QR ya venció" : "No hay respuesta del banco"}
              </p>
            </div>

            <div
              className={`w-full max-w-[min(92vw,calc(100dvh-330px))] rounded-3xl border-4 bg-white p-3 ${phase === "waiting" ? "border-black" : "border-black/15 opacity-30"}`}
            >
              {step.qrString ? (
                <QRCode value={step.qrString} size={512} viewBox="0 0 512 512" style={{ width: "100%", height: "auto" }} aria-label={`QR CoDi por ${fmtMXN(step.amount)}`} />
              ) : (
                <div className="grid aspect-square place-items-center">
                  <div className="h-12 w-12 animate-spin rounded-full border-4 border-black/10 border-t-[#B75D29] motion-reduce:animate-none" />
                </div>
              )}
            </div>

            <div className="w-full max-w-md space-y-3">
              {phase === "waiting" && (
                <p role="status" className="flex items-center justify-center gap-2 text-lg font-semibold">
                  <CanelitoSticker name="codi-esperando-pago" size={56} motion="float" /> Esperando el pago… te avisamos con sonido
                </p>
              )}
              {phase === "expired" && (
                <>
                  <p role="alert" className="flex items-center justify-center gap-2 rounded-2xl bg-[#FFF1D6] p-3 text-lg font-semibold text-[#5C3B00]">
                    <CanelitoSticker name="codi-pago-expirado" size={64} motion="nap" /> Nadie pagó a tiempo. Genera otro QR.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const v = step.amount;
                      reset();
                      void chargeCodi(v, "recent");
                    }}
                    className="min-h-16 w-full rounded-2xl bg-[#B75D29] text-xl font-bold text-white"
                  >
                    Generar otro QR por {fmtMXN(step.amount)}
                  </button>
                </>
              )}
              {phase === "error" && (
                <p role="alert" className="flex items-center justify-center gap-2 rounded-2xl bg-[#FBEAEA] p-3 text-lg font-semibold text-[#7A1F1F]">
                  <CanelitoSticker name="sin-internet" size={64} motion="wiggle" /> Sin señal. Seguimos revisando; si el cliente ya pagó, te avisamos al volver la red.
                </p>
              )}
              <button
                type="button"
                onClick={cancelQr}
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-black text-lg font-bold"
              >
                <X size={22} aria-hidden /> {phase === "waiting" || phase === "error" ? "Cancelar cobro" : "Volver al teclado"}
              </button>
            </div>
          </main>
        )}
        {ticketFor && <DigitalReceipt saleId={ticketFor} onClose={() => setTicketFor(null)} />}
      </div>
    );
  }

  // ─── Efectivo registrado ───
  if (step.kind === "cash") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-[#1E7A4C] px-5 text-center text-white">
        <span className="grid h-40 w-40 place-items-center rounded-full bg-[#F7F0E4] shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
          <CanelitoSticker name="pago-en-efectivo" size={128} motion="pop" priority />
        </span>
        <p className="text-3xl font-extrabold">Cobro en efectivo listo</p>
        <p className="font-display text-[clamp(3.5rem,18vw,7rem)] font-extrabold leading-none tabular-nums">{fmtMXN(step.amount)}</p>
        <p className="max-w-sm text-lg">
          {step.offline ? "Sin señal: quedó guardada en tu teléfono y se sube sola cuando vuelva la red." : `Venta ${step.saleNumber}`}
        </p>
        <div className="grid w-full max-w-md gap-3">
          <button type="button" onClick={reset} className="min-h-16 rounded-2xl bg-white text-xl font-bold text-[#1E7A4C]">
            Cobrar otro
          </button>
          {step.saleId && <ShareRow waHref={waHref} onTicket={() => setTicketFor(step.saleId)} dark />}
        </div>
        {ticketFor && <DigitalReceipt saleId={ticketFor} onClose={() => setTicketFor(null)} />}
      </div>
    );
  }

  // ─── Teclado ───
  const busy = step.kind === "creating";
  return (
    <div className="flex min-h-[100dvh] flex-col bg-white text-black">
      <header className="flex items-center justify-between gap-2 px-4 pt-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
        <Link
          href="/puesto"
          aria-label="Volver a Hoy"
          className="inline-flex min-h-12 items-center gap-1.5 rounded-full border-2 border-black/20 px-4 text-base font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B75D29]/40"
        >
          <ArrowLeft size={20} aria-hidden /> Hoy
        </Link>
        {stalls.length > 1 ? (
          <select
            aria-label="Puesto que cobra"
            value={stallId}
            onChange={(e) => setStallId(e.target.value)}
            disabled={busy}
            className="min-h-12 rounded-full border-2 border-black/20 bg-white px-3 text-base font-semibold"
          >
            {stalls.map((s) => (
              <option key={s.id} value={s.id}>
                Puesto {s.number}
              </option>
            ))}
          </select>
        ) : (
          stalls[0] && <span className="text-base font-semibold">Puesto {stalls[0].number}</span>
        )}
      </header>

      <div className="px-4 pt-3">
        <OfflineStatus compact />
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-4">
        <output aria-live="polite" aria-label="Monto a cobrar" className="font-display mt-3 block truncate text-center text-[clamp(3.25rem,17vw,5.5rem)] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
          {display}
        </output>

        <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pago">
          {(["CODI", "CASH"] as const).map((m) => {
            const disabled = m === "CODI" && !online;
            const active = method === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled || busy}
                onClick={() => setMethod(m)}
                className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 text-lg font-bold ${active ? "border-[#302D24] bg-[#302D24] text-white" : "border-black/20"} disabled:opacity-40`}
              >
                {m === "CODI" ? <QrCode size={22} aria-hidden /> : <Banknote size={22} aria-hidden />}
                {m === "CODI" ? (online ? "CoDi" : "CoDi (sin señal)") : "Efectivo"}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-base font-semibold">Toca un monto para cobrar al instante</p>
        <div className="mt-1 grid grid-cols-5 gap-2" role="group" aria-label="Montos rápidos">
          {presets.map((q) => (
            <button
              key={q}
              type="button"
              aria-label={`Cobrar ${q} pesos con ${method === "CODI" ? "CoDi" : "efectivo"}`}
              onClick={() => {
                setInput(String(q));
                charge(q, "preset");
              }}
              disabled={!stallId || busy}
              className="min-h-14 rounded-2xl border-2 border-[#B75D29] text-lg font-bold tabular-nums text-[#7A3A14] active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100"
            >
              ${q}
            </button>
          ))}
        </div>
        {recents.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Montos recientes">
            <span className="text-base font-semibold">Recientes:</span>
            {recents.map((q) => (
              <button
                key={q}
                type="button"
                aria-label={`Cobrar ${fmtMXN(q)} con ${method === "CODI" ? "CoDi" : "efectivo"}`}
                onClick={() => {
                  setInput(String(q));
                  charge(q, "recent");
                }}
                disabled={!stallId || busy}
                className="min-h-12 rounded-full bg-[#F3E9D7] px-4 text-lg font-bold tabular-nums disabled:opacity-40"
              >
                {fmtMXN(q)}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 grid flex-1 grid-cols-3 gap-2" role="group" aria-label="Teclado numérico">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              aria-label={k === "del" ? "Borrar último número" : k === "." ? "Punto decimal" : k}
              className="min-h-16 rounded-2xl bg-[#F3E9D7] text-3xl font-bold tabular-nums active:bg-[#E4D3B3]"
            >
              {k === "del" ? <Delete size={30} className="mx-auto" aria-hidden /> : k}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-2xl bg-[#FBEAEA] px-4 py-3 text-base font-semibold text-[#7A1F1F]">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => charge()}
          disabled={!valid || !stallId || busy}
          aria-label={valid ? `Cobrar ${fmtMXN(amount)} con ${method === "CODI" ? "CoDi" : "efectivo"}` : "Escribe un monto para cobrar"}
          className="mt-3 min-h-16 rounded-2xl bg-[#B75D29] text-2xl font-extrabold text-white active:scale-[0.98] disabled:bg-black/15 disabled:text-black/50 motion-reduce:active:scale-100"
        >
          {busy ? (method === "CODI" ? "Generando QR…" : "Guardando…") : valid ? `Cobrar ${fmtMXN(amount)}` : "Cobrar"}
        </button>
      </main>
    </div>
  );
}

function ShareRow({ waHref, onTicket, dark }: { waHref: string | null; onTicket: () => void; dark?: boolean }) {
  const cls = dark ? "border-2 border-white text-white" : "border-2 border-black";
  return (
    <div className="grid grid-cols-2 gap-3">
      <a
        href={waHref ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={!waHref}
        onClick={(e) => !waHref && e.preventDefault()}
        className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl text-lg font-bold ${cls} ${waHref ? "" : "opacity-50"}`}
      >
        <Send size={20} aria-hidden /> WhatsApp
      </a>
      <button type="button" onClick={onTicket} className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl text-lg font-bold ${cls}`}>
        <ReceiptText size={20} aria-hidden /> Ver ticket
      </button>
    </div>
  );
}
