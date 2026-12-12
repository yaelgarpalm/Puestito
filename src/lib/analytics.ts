/**
 * Analítica de producto, mínima y sin datos personales.
 *
 * - Solo eventos de esta lista y propiedades numéricas, booleanas o de catálogo cerrado:
 *   nunca nombres, correos, teléfonos, montos exactos de clientes, CLABE ni ids de personas.
 * - Respeta "No rastrear" / Global Privacy Control del navegador y la opción
 *   "Compartir datos de uso" en Ajustes (guardada en este dispositivo).
 * - Sin proveedor configurado no sale nada del dispositivo (en desarrollo se ve en consola).
 *
 * Conectar un proveedor: define NEXT_PUBLIC_ANALYTICS_ENDPOINT con una URL que acepte
 * POST JSON `{ event, props, at }` (p. ej. un endpoint propio que reenvíe a PostHog o Plausible),
 * o llama a `setAnalyticsSink()` al iniciar la app con el SDK que elijas.
 */

export type AnalyticsEvent =
  | "charge_started"
  | "charge_completed"
  | "charge_abandoned"
  | "charge_expired"
  | "offline_sale_recorded"
  | "offline_sale_synced"
  | "onboarding_started"
  | "onboarding_step_completed"
  | "onboarding_completed";

export type AnalyticsProps = Record<string, number | boolean | string>;

export type AnalyticsSink = (event: AnalyticsEvent, props: AnalyticsProps) => void;

export const ANALYTICS_OPTOUT_KEY = "puestito-analytics-optout";

/** Solo estos valores de texto se aceptan en propiedades (catálogo cerrado). */
const ALLOWED_STRINGS = new Set(["CODI", "CASH", "CARD", "MIXED", "quick", "pos", "demo", "keypad", "preset", "recent"]);
const STEP_PATTERN = /^[a-zA-Z_]{1,24}$/;

export function sanitizeProps(props: AnalyticsProps): AnalyticsProps {
  const out: AnalyticsProps = {};
  for (const [k, v] of Object.entries(props)) {
    if (!/^[a-zA-Z_]{1,32}$/.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && (ALLOWED_STRINGS.has(v) || (k === "step" && STEP_PATTERN.test(v)))) out[k] = v;
  }
  return out;
}

function defaultSink(): AnalyticsSink | null {
  const endpoint = process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
  if (endpoint) {
    return (event, props) => {
      const body = JSON.stringify({ event, props, at: new Date().toISOString() });
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }));
      } else {
        void fetch(endpoint, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      }
    };
  }
  if (process.env.NODE_ENV === "development") {
    return (event, props) => console.debug("[analytics]", event, props);
  }
  return null;
}

let sink: AnalyticsSink | null | undefined;

export function setAnalyticsSink(next: AnalyticsSink | null) {
  sink = next;
}

export function analyticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return false;
  try {
    return localStorage.getItem(ANALYTICS_OPTOUT_KEY) !== "1";
  } catch {
    return false;
  }
}

export function track(event: AnalyticsEvent, props: AnalyticsProps = {}) {
  if (!analyticsAllowed()) return;
  if (sink === undefined) sink = defaultSink();
  if (!sink) return;
  try {
    sink(event, sanitizeProps(props));
  } catch {
    /* la analítica nunca debe romper un cobro */
  }
}
