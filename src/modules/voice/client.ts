"use client";

/**
 * Anuncios de voz para el vendedor (Web Speech API).
 * La configuración fina vive en notification_preferences; aquí se leen
 * defaults razonables y se permite override por llamada.
 */

export interface VoiceConfig {
  enabled: boolean;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  announceAmount: boolean;
  announceProduct: boolean;
}

const DEFAULTS: VoiceConfig = {
  enabled: true,
  lang: "es-MX",
  rate: 1,
  pitch: 1,
  volume: 1,
  announceAmount: true,
  announceProduct: true,
};

let currentConfig: VoiceConfig = DEFAULTS;

export function configureVoice(config: Partial<VoiceConfig>) {
  currentConfig = { ...currentConfig, ...config };
}

export function getVoiceConfig() {
  return currentConfig;
}

export function speak(text: string, override?: Partial<VoiceConfig>, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  const cfg = { ...currentConfig, ...override };
  if (!cfg.enabled) {
    onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = cfg.lang;
  utter.rate = cfg.rate;
  utter.pitch = cfg.pitch;
  utter.volume = cfg.volume;

  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find((v) => v.lang === "es-MX") ??
    voices.find((v) => v.lang.startsWith("es"));
  if (preferred) utter.voice = preferred;
  if (onEnd) {
    utter.onend = () => onEnd();
    utter.onerror = () => onEnd();
  }

  window.speechSynthesis.speak(utter);
}

/** "85" → "85 pesos", 85.5 → "85 pesos con 50 centavos" (sin "$", que se lee "dólares"). */
export function pesosHablados(amount: number | string): string {
  const n = typeof amount === "number" ? amount : Number(String(amount).replace(/[$,\s]|MXN|pesos/gi, ""));
  if (!Number.isFinite(n)) return `${amount} pesos`;
  const pesos = Math.floor(n);
  const centavos = Math.round((n - pesos) * 100);
  return `${pesos} ${pesos === 1 ? "peso" : "pesos"}${centavos ? ` con ${centavos} centavos` : ""}`;
}

export const phrases = {
  paymentReceived: (amount: number | string) => `¡Pago recibido! ${pesosHablados(amount)}.`,
  /** Aviso del pago confirmado: "Pago de 85 pesos recibido". */
  paymentConfirmed: (amount: number | string) => `Pago de ${pesosHablados(amount)} recibido`,
  saleCompleted: (amount: number | string) => `¡Venta completada por ${pesosHablados(amount)}!`,
  dailyTotal: (amount: number | string) => `¡Llevas ${pesosHablados(amount)} vendidos hoy!`,
};
