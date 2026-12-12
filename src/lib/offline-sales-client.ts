"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/fetch";
import {
  OFFLINE_SALES_EVENT,
  QUEUE_KEY,
  SYNCED_KEY,
  enqueueSale,
  readQueue,
  readSynced,
  syncQueue,
  type OfflineSale,
  type OfflineSaleItem,
  type SyncReport,
  type SyncedSale,
} from "@/lib/offline-sales";
import { track } from "@/lib/analytics";

const store = {
  getItem: (k: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(k)),
  setItem: (k: string, v: string) => {
    if (typeof localStorage !== "undefined") localStorage.setItem(k, v);
  },
};

function emit() {
  window.dispatchEvent(new Event(OFFLINE_SALES_EVENT));
}

/** ¿Vale la pena intentar la red? Sin red se guarda directo en la cola. */
export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Guarda una venta en efectivo en este dispositivo para subirla después. */
export function saveOfflineCashSale(stallId: string, items: OfflineSaleItem[], idempotencyKey = crypto.randomUUID()): OfflineSale {
  const sale = enqueueSale(store, { id: idempotencyKey, stallId, items });
  track("offline_sale_recorded", { items: items.length });
  emit();
  return sale;
}

let running: Promise<SyncReport> | null = null;

/** Sube las ventas pendientes. Una sola subida a la vez (también entre pestañas si el navegador lo permite). */
export function syncOfflineSales(): Promise<SyncReport> {
  if (running) return running;
  const run = async (): Promise<SyncReport> => {
    const report = await syncQueue(store, async (body) => {
      const res = await apiFetch("/api/v1/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json: unknown = await res.json().catch(() => null);
      return { status: res.status, json };
    });
    for (const s of report.synced) track("offline_sale_synced", { priceChanged: s.priceChanged });
    emit();
    return report;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  running = (locks ? locks.request("puestito-offline-sync", run) : run()).finally(() => {
    running = null;
  });
  return running;
}

export interface OfflineSalesState {
  online: boolean;
  pending: OfflineSale[];
  review: OfflineSale[];
  synced: SyncedSale[];
  syncing: boolean;
  syncNow: () => Promise<void>;
}

/** Estado de la cola + subida automática al volver la red y cada 30 s mientras haya pendientes. */
export function useOfflineSales(autoSync = true): OfflineSalesState {
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<OfflineSale[]>([]);
  const [synced, setSynced] = useState<SyncedSale[]>([]);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(() => {
    setQueue(readQueue(store));
    setSynced(readSynced(store));
  }, []);

  const syncNow = useCallback(async () => {
    if (isOffline() || readQueue(store).every((q) => q.state !== "pending")) return;
    setSyncing(true);
    try {
      await syncOfflineSales();
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [refresh]);

  useEffect(() => {
    const onNet = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && autoSync) void syncNow();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === QUEUE_KEY || e.key === SYNCED_KEY) refresh();
    };
    // Estado inicial leído del navegador y del almacenamiento local al montar.
    onNet();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    window.addEventListener(OFFLINE_SALES_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    const timer = autoSync ? setInterval(() => void syncNow(), 30_000) : null;
    return () => {
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
      window.removeEventListener(OFFLINE_SALES_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
      if (timer) clearInterval(timer);
    };
  }, [autoSync, refresh, syncNow]);

  return {
    online,
    pending: queue.filter((q) => q.state === "pending"),
    review: queue.filter((q) => q.state === "review"),
    synced,
    syncing,
    syncNow,
  };
}

/** Copia local de datos para trabajar sin red (catálogo, puestos). Nunca guarda datos de pago. */
export function cacheSet(key: string, value: unknown) {
  try {
    localStorage.setItem(`puestito-cache:${key}`, JSON.stringify({ at: Date.now(), value }));
  } catch {
    /* almacenamiento lleno: se sigue sin caché */
  }
}

export function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`puestito-cache:${key}`);
    return raw ? ((JSON.parse(raw) as { value: T }).value ?? null) : null;
  } catch {
    return null;
  }
}

/** GET a la API con respaldo local: si no hay red devuelve la última copia guardada. */
export async function cachedGet<T>(url: string, key: string, pick: (json: { ok: boolean; data: unknown }) => T | null): Promise<{ value: T | null; fromCache: boolean }> {
  try {
    const res = await apiFetch(url);
    const json = (await res.json()) as { ok: boolean; data: unknown };
    const value = json.ok ? pick(json) : null;
    if (value != null) cacheSet(key, value);
    return { value: value ?? cacheGet<T>(key), fromCache: value == null };
  } catch {
    return { value: cacheGet<T>(key), fromCache: true };
  }
}
