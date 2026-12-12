/** Tamaño de letra elegido por la persona (accesibilidad). Escala todo porque Tailwind usa rem. */
export const TEXT_SIZE_KEY = "puestito-text-size";
export const TEXT_SIZES = [
  { id: "normal", label: "Normal" },
  { id: "large", label: "Grande" },
  { id: "xl", label: "Muy grande" },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["id"];

export function isTextSize(v: unknown): v is TextSize {
  return TEXT_SIZES.some((s) => s.id === v);
}

/** Script en línea para el <head>: aplica el tamaño guardado antes del primer pintado (sin salto). */
export const TEXT_SIZE_BOOT_SCRIPT = `try{var t=localStorage.getItem("${TEXT_SIZE_KEY}");if(t==="large"||t==="xl")document.documentElement.dataset.textSize=t}catch(e){}`;

export function applyTextSize(size: TextSize) {
  if (size === "normal") delete document.documentElement.dataset.textSize;
  else document.documentElement.dataset.textSize = size;
  try {
    localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    /* modo privado: se aplica solo a esta visita */
  }
}
