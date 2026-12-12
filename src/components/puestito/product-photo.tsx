"use client";

import { useState } from "react";

/**
 * Foto de producto con un respaldo digno: si no hay foto (o falla al cargar) se muestra
 * el nombre del producto sobre crema, no un ícono genérico ni un emoji.
 */
export function ProductPhoto({ src, name, className = "", textClassName = "text-3xl" }: { src: string | null | undefined; name: string; className?: string; textClassName?: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element -- fotos subidas por los puestos desde varios orígenes
    return <img src={src} alt={name} loading="lazy" decoding="async" onError={() => setFailed(true)} className={`h-full w-full object-cover ${className}`} />;
  }
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div
      role="img"
      aria-label={`${name} (sin foto)`}
      className={`grid h-full w-full place-items-center bg-[radial-gradient(circle_at_30%_25%,#FBF6EC,#F3E9D7_70%)] ${className}`}
    >
      <span aria-hidden className={`font-extrabold tracking-tight text-[#B75D29]/70 ${textClassName}`}>
        {initials || "•"}
      </span>
    </div>
  );
}
