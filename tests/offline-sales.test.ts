import { test } from "node:test";
import assert from "node:assert/strict";
import { enqueueSale, readQueue, readSynced, syncQueue, totalCents, type KeyValueStore, type PostSale } from "../src/lib/offline-sales.ts";

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/** Servidor falso con la misma regla de idempotencia que /api/v1/sales: una venta por clave. */
function fakeServer() {
  const sales = new Map<string, { saleId: string; number: string; total: string }>();
  const post: PostSale = async (body) => {
    const key = String(body.idempotencyKey);
    const existing = sales.get(key);
    if (existing) return { status: 200, json: { ok: true, data: { ...existing, replayed: true } } };
    const created = { saleId: `s${sales.size + 1}`, number: `V-${sales.size + 1}`, total: String(body.clientTotal) };
    sales.set(key, created);
    return { status: 201, json: { ok: true, data: created } };
  };
  return { sales, post };
}

const items = [{ name: "Jitomate", quantity: 1.25, unitPrice: 32 }];

test("calcula el total en centavos igual que el servidor (por línea, redondeado)", () => {
  assert.equal(totalCents([{ name: "a", quantity: 0.333, unitPrice: 10 }]), 333);
  assert.equal(totalCents([{ name: "a", quantity: 1.25, unitPrice: 32 }, { name: "b", quantity: 3, unitPrice: 0.1 }]), 4030);
});

test("guardar la misma venta dos veces no la duplica en la cola", () => {
  const store = memoryStore();
  enqueueSale(store, { id: "k1", stallId: "st", items });
  enqueueSale(store, { id: "k1", stallId: "st", items });
  assert.equal(readQueue(store).length, 1);
});

test("sin red la venta se queda pendiente y se sube una sola vez al volver", async () => {
  const store = memoryStore();
  const server = fakeServer();
  enqueueSale(store, { id: "k1", stallId: "st", items });

  const offline = await syncQueue(store, async () => {
    throw new TypeError("Failed to fetch");
  });
  assert.equal(offline.stoppedOffline, true);
  assert.equal(readQueue(store).length, 1);

  const online = await syncQueue(store, server.post);
  assert.equal(online.synced.length, 1);
  assert.equal(readQueue(store).length, 0);
  assert.equal(server.sales.size, 1);

  // Un reintento extra (por ejemplo, otra pestaña) no crea nada nuevo.
  await syncQueue(store, server.post);
  assert.equal(server.sales.size, 1);
});

test("doble envío simultáneo de la misma cola produce una sola venta en el servidor", async () => {
  const a = memoryStore();
  const server = fakeServer();
  enqueueSale(a, { id: "k1", stallId: "st", items });
  enqueueSale(a, { id: "k2", stallId: "st", items });
  // Dos sincronizaciones a la vez sobre el mismo almacenamiento (dos pestañas sin candado).
  await Promise.all([syncQueue(a, server.post), syncQueue(a, server.post)]);
  assert.equal(server.sales.size, 2);
  assert.equal(readQueue(a).length, 0);
});

test("si la respuesta se pierde, el reintento recibe la misma venta (no otra)", async () => {
  const store = memoryStore();
  const server = fakeServer();
  enqueueSale(store, { id: "k1", stallId: "st", items });
  // El servidor guarda la venta pero la respuesta nunca llega.
  await syncQueue(store, async (body) => {
    await server.post(body);
    throw new TypeError("network lost");
  });
  assert.equal(readQueue(store).length, 1);
  const report = await syncQueue(store, server.post);
  assert.equal(server.sales.size, 1);
  assert.equal(report.synced[0].id, "s1");
});

test("errores 5xx se reintentan; rechazos 4xx quedan para revisión con su motivo", async () => {
  const store = memoryStore();
  enqueueSale(store, { id: "k1", stallId: "st", items });
  const r1 = await syncQueue(store, async () => ({ status: 503, json: null }));
  assert.equal(r1.stoppedOffline, true);
  assert.equal(readQueue(store)[0].state, "pending");
  assert.equal(readQueue(store)[0].attempts, 1);

  const r2 = await syncQueue(store, async () => ({ status: 403, json: { ok: false, error: "Sin acceso a ese puesto" } }));
  assert.equal(r2.review.length, 1);
  assert.equal(readQueue(store)[0].state, "review");
  assert.equal(readQueue(store)[0].lastError, "Sin acceso a ese puesto");

  // Lo que está en revisión no se reintenta solo.
  let calls = 0;
  await syncQueue(store, async () => {
    calls++;
    return { status: 201, json: { ok: true, data: {} } };
  });
  assert.equal(calls, 0);
});

test("una sesión vencida (401) no marca la venta como rechazada", async () => {
  const store = memoryStore();
  enqueueSale(store, { id: "k1", stallId: "st", items });
  await syncQueue(store, async () => ({ status: 401, json: { ok: false, error: "No autenticado" } }));
  assert.equal(readQueue(store)[0].state, "pending");
});

test("avisa cuando el precio cambió en el servidor mientras no había red", async () => {
  const store = memoryStore();
  enqueueSale(store, { id: "k1", stallId: "st", items });
  await syncQueue(store, async () => ({ status: 201, json: { ok: true, data: { saleId: "s1", number: "V-1", total: "45.00", priceChanged: true } } }));
  const [log] = readSynced(store);
  assert.equal(log.priceChanged, true);
  assert.equal(log.clientTotalCents, 4000);
});
