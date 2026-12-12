/** Montos rápidos del teclado de cobro: los que el vendedor configura y los que más cobra. */

export const DEFAULT_QUICK_AMOUNTS = [20, 50, 100, 200, 500];
const PRESET_KEY = "puestito-quick-amounts";
const recentKey = (stallId: string) => `puestito-recent-amounts:${stallId}`;
export const MAX_AMOUNT = 50_000;

function readList(key: string): number[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === "number" && n > 0 && n <= MAX_AMOUNT) : [];
  } catch {
    return [];
  }
}

export function getPresetAmounts(): number[] {
  const list = readList(PRESET_KEY);
  return list.length ? list.slice(0, 5) : DEFAULT_QUICK_AMOUNTS;
}

export function setPresetAmounts(amounts: number[]) {
  const clean = [...new Set(amounts.filter((n) => n > 0 && n <= MAX_AMOUNT).map((n) => Math.round(n * 100) / 100))].slice(0, 5);
  localStorage.setItem(PRESET_KEY, JSON.stringify(clean));
}

/** Últimos montos cobrados que no están ya en los rápidos (máx. 3). */
export function getRecentAmounts(stallId: string, exclude: number[]): number[] {
  return readList(recentKey(stallId)).filter((n) => !exclude.includes(n)).slice(0, 3);
}

export function pushRecentAmount(stallId: string, amount: number) {
  const next = [amount, ...readList(recentKey(stallId)).filter((n) => n !== amount)].slice(0, 6);
  localStorage.setItem(recentKey(stallId), JSON.stringify(next));
}
