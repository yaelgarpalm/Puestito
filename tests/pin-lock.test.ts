import { test } from "node:test";
import assert from "node:assert/strict";
import { clearPin, hasPin, isValidPin, setPin, verifyPin, PIN_MAX_ATTEMPTS, type KeyValueStore } from "../src/lib/pin-lock.ts";

function memoryStore(): KeyValueStore & { dump: () => string } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    dump: () => [...m.values()].join("|"),
  };
}

test("rechaza PIN fáciles o mal formados", () => {
  for (const p of ["1234", "0000", "1111", "123", "12a4", "12345"]) assert.equal(isValidPin(p), false, p);
  assert.equal(isValidPin("2580"), true);
});

test("nunca guarda el PIN en texto plano", async () => {
  const store = memoryStore();
  await setPin(store, "u1", "2580");
  assert.equal(hasPin(store, "u1"), true);
  assert.equal(store.dump().includes("2580"), false);
});

test("desbloquea con el PIN correcto y solo para su usuario", async () => {
  const store = memoryStore();
  await setPin(store, "u1", "2580");
  assert.deepEqual(await verifyPin(store, "u1", "2580"), { ok: true });
  assert.equal((await verifyPin(store, "u2", "2580")).ok, false);
});

test(`tras ${PIN_MAX_ATTEMPTS} intentos fallidos se borra y obliga a entrar con contraseña`, async () => {
  const store = memoryStore();
  await setPin(store, "u1", "2580");
  for (let i = 1; i < PIN_MAX_ATTEMPTS; i++) {
    const r = await verifyPin(store, "u1", "9999");
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.remaining, PIN_MAX_ATTEMPTS - i);
  }
  const last = await verifyPin(store, "u1", "9999");
  assert.equal(last.ok, false);
  if (!last.ok) assert.equal(last.wiped, true);
  assert.equal(hasPin(store, "u1"), false);
  // Ni el PIN correcto sirve ya.
  assert.equal((await verifyPin(store, "u1", "2580")).ok, false);
});

test("un acierto reinicia el contador de fallos", async () => {
  const store = memoryStore();
  await setPin(store, "u1", "2580");
  await verifyPin(store, "u1", "9999");
  await verifyPin(store, "u1", "2580");
  const r = await verifyPin(store, "u1", "9999");
  assert.ok(!r.ok && r.remaining === PIN_MAX_ATTEMPTS - 1);
  clearPin(store, "u1");
  assert.equal(hasPin(store, "u1"), false);
});
