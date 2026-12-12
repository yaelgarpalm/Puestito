"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useRef, useState } from "react";
import { speak, phrases } from "@/modules/voice/client";
import { apiFetch } from "@/lib/fetch";
import { fmtMXN } from "@/components/puestito/ui";
import {
  PAYMENT_CONFIRMED_EVENT,
  getPaymentAlertPrefs,
  playPaymentSound,
  vibratePayment,
  type PaymentConfirmedDetail,
} from "@/lib/payment-alert";

const SHOW_MS = 2000;
const POLL_MS = 5000;
/** Solo se anuncian pagos recientes; los viejos no deben "sonar" al abrir el panel. */
const FRESH_MS = 2 * 60_000;

interface PaymentNotification {
  id: string;
  type: string;
  createdAt: string;
  data: { saleId?: string; amount?: number; saleNumber?: string } | null;
}

/**
 * Aviso global de pago confirmado (pantalla completa, sonido, vibración y voz).
 * Escucha el evento del punto de venta y las notificaciones que crea el webhook de PEY,
 * para avisar aunque el vendedor esté en otra pantalla del panel.
 */
export default function PaymentConfirmation() {
  const [current, setCurrent] = useState<PaymentConfirmedDetail | null>(null);
  const queue = useRef<PaymentConfirmedDetail[]>([]);
  const seenSales = useRef(new Set<string>());
  const seenNotifications = useRef(new Set<string>());
  const showing = useRef(false);
  const showNextRef = useRef<() => void>(() => {});
  const showNext = useCallback(() => showNextRef.current(), []);

  useEffect(() => {
    showNextRef.current = () => {
    const next = queue.current.shift();
    if (!next) {
      showing.current = false;
      setCurrent(null);
      return;
    }
    showing.current = true;
    const prefs = getPaymentAlertPrefs();
    if (!prefs.muted) {
      if (prefs.sound) void playPaymentSound();
      if (prefs.vibrate) vibratePayment();
      if (prefs.voice) speak(phrases.paymentConfirmed(next.amount));
    }
    if (!prefs.animation) {
      // Sin animación: solo sonido/voz; pasar al siguiente enseguida.
      setCurrent(null);
      setTimeout(showNext, 400);
      return;
    }
    setCurrent(next);
    };
  }, [showNext]);

  const enqueue = useCallback(
    (detail: PaymentConfirmedDetail) => {
      if (detail.saleId) {
        if (seenSales.current.has(detail.saleId)) return;
        seenSales.current.add(detail.saleId);
      }
      queue.current.push(detail);
      if (!showing.current) showNext();
    },
    [showNext],
  );

  // Pagos confirmados desde el punto de venta de esta misma pantalla.
  useEffect(() => {
    const onEvent = (e: Event) => enqueue((e as CustomEvent<PaymentConfirmedDetail>).detail);
    window.addEventListener(PAYMENT_CONFIRMED_EVENT, onEvent);
    return () => window.removeEventListener(PAYMENT_CONFIRMED_EVENT, onEvent);
  }, [enqueue]);

  // Pagos confirmados por el webhook (QR permanente, pedidos, otra pestaña…).
  useEffect(() => {
    let stopped = false;
    async function poll() {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await apiFetch("/api/v1/notifications?unread=true");
        const j = await r.json();
        if (stopped || !j.ok) return;
        const fresh = (j.data.notifications as PaymentNotification[]).filter(
          (n) =>
            n.type === "payment.received" &&
            !seenNotifications.current.has(n.id) &&
            Date.now() - new Date(n.createdAt).getTime() < FRESH_MS,
        );
        if (!fresh.length) return;
        for (const n of fresh.reverse()) {
          seenNotifications.current.add(n.id);
          if (n.data?.amount != null) {
            enqueue({ amount: Number(n.data.amount), saleId: n.data.saleId, saleNumber: n.data.saleNumber, method: "CODI" });
          }
        }
        await apiFetch("/api/v1/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: fresh.map((n) => n.id) }),
        });
      } catch {
        /* sin red: se reintenta en el siguiente ciclo */
      }
    }
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [enqueue]);

  // Se cierra solo a los 2 segundos.
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(showNext, SHOW_MS);
    return () => clearTimeout(t);
  }, [current, showNext]);

  if (!current) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      onClick={showNext}
      className="pago-overlay fixed inset-0 z-[3000] flex cursor-pointer flex-col items-center justify-center bg-[#1E7A4C] px-6 text-center text-white"
    >
      {/* Aro que se dibuja + Canelito celebrando dentro (sin movimiento si se pidió reducirlo). */}
      <div className="relative grid h-44 w-44 place-items-center sm:h-56 sm:w-56">
        <svg viewBox="0 0 120 120" className="pago-check absolute inset-0 h-full w-full" aria-hidden>
          <circle cx="60" cy="60" r="54" fill="#F7F0E4" stroke="rgb(255 255 255 / 0.25)" strokeWidth="8" />
          <circle className="pago-aro" cx="60" cy="60" r="54" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
        </svg>
        <CanelitoSticker key={current.saleNumber ?? current.amount} name="pago-aprobado" size={128} motion="pop" priority className="relative" />
      </div>
      <p className="mt-6 text-xl font-semibold text-white/85 sm:text-2xl">Pago recibido</p>
      <p className="font-display mt-1 text-6xl font-extrabold tracking-[-0.04em] tabular-nums sm:text-8xl">
        {fmtMXN(current.amount)}
      </p>
      {current.saleNumber && <p className="mt-3 text-base text-white/75">Venta {current.saleNumber}</p>}
      <p className="sr-only">Toca para cerrar</p>
    </div>
  );
}
