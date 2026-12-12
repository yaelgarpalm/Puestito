/**
 * PIN de 4 dígitos para desbloquear la app en ESTE dispositivo, después de una sesión válida.
 *
 * - No reemplaza el inicio de sesión: si se olvida o se falla 5 veces, se borra y se pide
 *   correo y contraseña otra vez.
 * - Nunca se guarda el PIN: solo un hash PBKDF2-SHA256 (210 000 vueltas) con sal aleatoria,
 *   ligado al usuario. En web el mejor almacenamiento disponible es el del navegador; en la app
 *   móvil debe usarse el llavero del sistema (Keychain / Keystore).
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredPin {
  v: 1;
  userId: string;
  salt: string;
  hash: string;
  failed: number;
}

export const PIN_MAX_ATTEMPTS = 5;
const ITERATIONS = 210_000;
const pinKey = (userId: string) => `puestito-pin:${userId}`;

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin) && !["0000", "1111", "1234", "4321"].includes(pin);
}

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, userId: string): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const material = await subtle.importKey("raw", new TextEncoder().encode(`${userId}:${pin}`), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, material, 256);
  return toB64(bits);
}

function read(store: KeyValueStore, userId: string): StoredPin | null {
  try {
    const raw = store.getItem(pinKey(userId));
    const parsed = raw ? (JSON.parse(raw) as StoredPin) : null;
    return parsed && parsed.v === 1 && parsed.userId === userId ? parsed : null;
  } catch {
    return null;
  }
}

export function hasPin(store: KeyValueStore, userId: string): boolean {
  return read(store, userId) !== null;
}

export async function setPin(store: KeyValueStore, userId: string, pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error("Usa 4 números que no sean fáciles de adivinar");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, userId);
  const entry: StoredPin = { v: 1, userId, salt: toB64(salt), hash, failed: 0 };
  store.setItem(pinKey(userId), JSON.stringify(entry));
}

export function clearPin(store: KeyValueStore, userId: string) {
  store.removeItem(pinKey(userId));
}

export type VerifyResult = { ok: true } | { ok: false; remaining: number; wiped: boolean };

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPin(store: KeyValueStore, userId: string, pin: string): Promise<VerifyResult> {
  const entry = read(store, userId);
  if (!entry) return { ok: false, remaining: 0, wiped: true };
  const hash = await derive(pin, fromB64(entry.salt), userId);
  if (constantTimeEqual(hash, entry.hash)) {
    store.setItem(pinKey(userId), JSON.stringify({ ...entry, failed: 0 }));
    return { ok: true };
  }
  const failed = entry.failed + 1;
  if (failed >= PIN_MAX_ATTEMPTS) {
    clearPin(store, userId);
    return { ok: false, remaining: 0, wiped: true };
  }
  store.setItem(pinKey(userId), JSON.stringify({ ...entry, failed }));
  return { ok: false, remaining: PIN_MAX_ATTEMPTS - failed, wiped: false };
}
