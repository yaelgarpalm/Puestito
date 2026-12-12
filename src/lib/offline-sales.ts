/**
 * Cola de ventas sin conexión (solo efectivo).
 *
 * Cómo funciona:
 * - Cada venta se guarda en el dispositivo con un idempotencyKey generado al registrarla.
 *   Ese mismo key viaja en cada reintento, así que el servidor nunca la cuenta dos veces.
 * - Al volver la red se suben de una en una, en el orden en que se hicieron.
 * - Errores de red o del servidor (5xx, 429): la venta se queda pendiente y se reintenta.
 * - El servidor la rechaza (4xx): se marca "por revisar" con el motivo; no se reintenta sola.
 *
 * Conflictos (precio o existencias cambiaron mientras no había red):
 * - Precio: manda el precio del catálogo en el servidor. Si el total guardado no coincide
 *   con lo que vio el vendedor, la venta se registra igual y se avisa la diferencia.
 * - Existencias: se descuentan aunque queden en negativo; el vendedor ve el ajuste en Inventario.
 *
 * Este módulo no toca `window` directamente: recibe almacenamiento y fetch, para poder probarlo.
 */

export interface OfflineSaleItem {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export type OfflineSaleState = "pending" | "review";

export interface OfflineSale {
  /** También es el idempotencyKey de la venta. */
  id: string;
  stallId: string;
  items: OfflineSaleItem[];
  /** Total que vio el vendedor (en centavos para no acumular errores de punto flotante). */
  clientTotalCents: number;
  occurredAt: string;
  state: OfflineSaleState;
  attempts: number;
  lastError?: string;
}

export interface SyncedSale {
  id: string;
  number: string;
  total: string;
  clientTotalCents: number;
  priceChanged: boolean;
  syncedAt: string;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PostSale = (body: Record<string, unknown>) => Promise<{ status: number; json: unknown }>;

export const QUEUE_KEY = "puestito-offline-sales";
export const SYNCED_KEY = "puestito-offline-synced";
export const OFFLINE_SALES_EVENT = "puestito:offline-sales-changed";
const MAX_SYNCED_LOG = 20;

function readJson<T>(store: KeyValueStore, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function readQueue(store: KeyValueStore): OfflineSale[] {
  const list = readJson<unknown>(store, QUEUE_KEY, []);
  return Array.isArray(list) ? (list as OfflineSale[]) : [];
}

export function readSynced(store: KeyValueStore): SyncedSale[] {
  const list = readJson<unknown>(store, SYNCED_KEY, []);
  return Array.isArray(list) ? (list as SyncedSale[]) : [];
}

function writeQueue(store: KeyValueStore, list: OfflineSale[]) {
  store.setItem(QUEUE_KEY, JSON.stringify(list));
}

/** Total en centavos con la misma regla que el servidor (importe por línea redondeado a centavos). */
export function totalCents(items: OfflineSaleItem[]): number {
  return items.reduce((acc, i) => acc + Math.round(Math.round(i.quantity * 1000) * Math.round(i.unitPrice * 100) / 1000), 0);
}

export function enqueueSale(
  store: KeyValueStore,
  sale: { id: string; stallId: string; items: OfflineSaleItem[]; occurredAt?: Date },
): OfflineSale {
  const entry: OfflineSale = {
    id: sale.id,
    stallId: sale.stallId,
    items: sale.items,
    clientTotalCents: totalCents(sale.items),
    occurredAt: (sale.occurredAt ?? new Date()).toISOString(),
    state: "pending",
    attempts: 0,
  };
  const queue = readQueue(store);
  if (!queue.some((q) => q.id === entry.id)) writeQueue(store, [...queue, entry]);
  return entry;
}

export function discardSale(store: KeyValueStore, id: string) {
  writeQueue(store, readQueue(store).filter((q) => q.id !== id));
}

/** Vuelve a poner en la cola una venta "por revisar" (el vendedor decide reintentarla). */
export function retrySale(store: KeyValueStore, id: string) {
  writeQueue(store, readQueue(store).map((q) => (q.id === id ? { ...q, state: "pending", lastError: undefined } : q)));
}

export interface SyncReport {
  synced: SyncedSale[];
  review: OfflineSale[];
  /** Se detuvo porque no hay red o el servidor no respondió; queda pendiente. */
  stoppedOffline: boolean;
  remaining: number;
}

function errorMessage(json: unknown, fallback: string): string {
  if (json && typeof json === "object" && "error" in json && typeof (json as { error: unknown }).error === "string") {
    return (json as { error: string }).error;
  }
  return fallback;
}

/** Sube la cola en orden. Seguro de llamar varias veces: el idempotencyKey evita duplicados. */
export async function syncQueue(store: KeyValueStore, post: PostSale): Promise<SyncReport> {
  const report: SyncReport = { synced: [], review: [], stoppedOffline: false, remaining: 0 };

  for (const sale of readQueue(store)) {
    if (sale.state !== "pending") continue;
    let res: { status: number; json: unknown };
    try {
      res = await post({
        stallId: sale.stallId,
        items: sale.items,
        paymentMethod: "CASH",
        idempotencyKey: sale.id,
        occurredAt: sale.occurredAt,
        clientTotal: sale.clientTotalCents / 100,
      });
    } catch {
      report.stoppedOffline = true;
      break;
    }

    const current = readQueue(store);
    if (res.status >= 200 && res.status < 300) {
      const data = (res.json as { data?: { saleId?: string; number?: string; total?: string; priceChanged?: boolean } }).data ?? {};
      const synced: SyncedSale = {
        id: data.saleId ?? sale.id,
        number: data.number ?? "",
        total: data.total ?? String(sale.clientTotalCents / 100),
        clientTotalCents: sale.clientTotalCents,
        priceChanged: data.priceChanged === true,
        syncedAt: new Date().toISOString(),
      };
      report.synced.push(synced);
      writeQueue(store, current.filter((q) => q.id !== sale.id));
      store.setItem(SYNCED_KEY, JSON.stringify([synced, ...readSynced(store)].slice(0, MAX_SYNCED_LOG)));
      continue;
    }

    if (res.status >= 500 || res.status === 429 || res.status === 0) {
      writeQueue(store, current.map((q) => (q.id === sale.id ? { ...q, attempts: q.attempts + 1 } : q)));
      report.stoppedOffline = true;
      break;
    }

    // 4xx: el servidor no la acepta (sesión vencida, puesto sin acceso, datos inválidos).
    if (res.status === 401) {
      // Sin sesión no es culpa de la venta: se queda pendiente hasta que vuelva a entrar.
      report.stoppedOffline = true;
      break;
    }
    const reviewed: OfflineSale = {
      ...sale,
      state: "review",
      attempts: sale.attempts + 1,
      lastError: errorMessage(res.json, "El servidor no aceptó esta venta"),
    };
    report.review.push(reviewed);
    writeQueue(store, current.map((q) => (q.id === sale.id ? reviewed : q)));
  }

  report.remaining = readQueue(store).filter((q) => q.state === "pending").length;
  return report;
}
