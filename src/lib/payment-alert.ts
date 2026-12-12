"use client";

/**
 * Aviso de pago confirmado para el vendedor: sonido, vibración, animación y voz.
 * Las preferencias viven en localStorage del dispositivo (cada teléfono decide).
 */

export interface PaymentAlertPrefs {
  /** Silencia sonido, voz y vibración de una vez. */
  muted: boolean;
  sound: boolean;
  vibrate: boolean;
  voice: boolean;
  animation: boolean;
}

export interface PaymentConfirmedDetail {
  amount: number;
  saleId?: string | null;
  saleNumber?: string | null;
  method?: "CODI" | "CARD" | "CASH" | "MIXED";
}

export const PAYMENT_ALERT_KEY = "puestito-payment-alert";
export const PAYMENT_CONFIRMED_EVENT = "puestito:payment-confirmed";

export const DEFAULT_PAYMENT_ALERT: PaymentAlertPrefs = {
  muted: false,
  sound: true,
  vibrate: true,
  voice: true,
  animation: true,
};

export function getPaymentAlertPrefs(): PaymentAlertPrefs {
  if (typeof window === "undefined") return DEFAULT_PAYMENT_ALERT;
  try {
    const raw = localStorage.getItem(PAYMENT_ALERT_KEY);
    return raw ? { ...DEFAULT_PAYMENT_ALERT, ...(JSON.parse(raw) as Partial<PaymentAlertPrefs>) } : DEFAULT_PAYMENT_ALERT;
  } catch {
    return DEFAULT_PAYMENT_ALERT;
  }
}

export function setPaymentAlertPrefs(prefs: PaymentAlertPrefs) {
  localStorage.setItem(PAYMENT_ALERT_KEY, JSON.stringify(prefs));
}

/** Avisa a la pantalla (overlay global) que un pago quedó confirmado. */
export function notifyPaymentConfirmed(detail: PaymentConfirmedDetail) {
  window.dispatchEvent(new CustomEvent<PaymentConfirmedDetail>(PAYMENT_CONFIRMED_EVENT, { detail }));
}

/** Sonido de éxito: archivo configurable o, si no hay o falla, un acorde corto sintetizado. */
export async function playPaymentSound() {
  const url = process.env.NEXT_PUBLIC_PAYMENT_SOUND_URL;
  if (url) {
    try {
      const audio = new Audio(url);
      audio.volume = 1;
      await audio.play();
      return;
    } catch {
      /* sin archivo o bloqueado: usar el sintetizado */
    }
  }
  playChime();
}

let ctx: AudioContext | null = null;

function playChime() {
  const AC =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const ac = (ctx ??= new AC());
  const now = ac.currentTime;
  // Do–Mi–Sol ascendente, campanita breve (≈0.6 s).
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = now + i * 0.11;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.28, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  });
}

export function vibratePayment() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate([200, 100, 200]);
}
