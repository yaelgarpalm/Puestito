"use client";

import { ReactNode } from "react";
import clsx from "clsx";

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx("bg-white rounded-2xl border border-[#E4D8C3] shadow-[0_1px_2px_rgba(23,34,28,0.04),0_4px_16px_rgba(23,34,28,0.04)]", className)}>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <Card className={clsx("p-4", accent && "bg-[#B75D29] text-white border-transparent")}>
      <p className={clsx("text-base font-medium", accent ? "text-white/80" : "text-[#3D392F]")}>{label}</p>
      <p className={clsx("text-2xl font-bold mt-1 tnum tracking-tight", accent ? "text-white" : "text-[#302D24]")}>{value}</p>
      {hint && <p className={clsx("text-base mt-1", accent ? "text-white/90" : "text-[#3D392F]")}>{hint}</p>}
    </Card>
  );
}

export function Btn({
  children, onClick, variant = "primary", className, disabled, type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "accent" | "ghost" | "danger";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const styles = {
    primary: "bg-[#B75D29] text-white hover:bg-[#302D24]",
    accent: "bg-[#D99D48] text-[#302D24] hover:brightness-95",
    ghost: "bg-white text-[#302D24] border-2 border-[#302D24]/35 hover:bg-[#F3E9D7] hover:border-[#B75D29]/40",
    danger: "bg-[#D94B4B] text-white hover:bg-[#B93A3A]",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "puestito-touch puestito-focus inline-flex items-center justify-center gap-2 min-h-14 rounded-xl px-5 py-3 text-base font-bold transition-[transform,background-color,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
        styles, className,
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "green" | "yellow" | "red" | "blue" }) {
  const tones = {
    neutral: "bg-[#F7F0E4] text-[#3D392F]",
    green: "bg-[#F3E9D7] text-[#302D24]",
    yellow: "bg-[#FDF3DC] text-[#8A6410]",
    red: "bg-[#FBEAEA] text-[#B93A3A]",
    blue: "bg-[#F3E9D7] text-[#9A4A20]",
  }[tone];
  return <span className={clsx("inline-flex items-center rounded-full px-2.5 py-0.5 text-base font-medium", tones)}>{children}</span>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-[#302D24] tracking-tight">{title}</h1>
        {subtitle && <p className="text-base text-[#3D392F] mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-[#3D392F]" role="status" aria-live="polite">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#B75D29] border-t-transparent" />
      {label}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-10 text-[#3D392F]">
      <p className="font-medium text-[#302D24]">{title}</p>
      {hint && <p className="text-base mt-1">{hint}</p>}
    </div>
  );
}

export const fmtMXN = (v: string | number | null | undefined) =>
  `$${Number(v ?? 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-base font-semibold text-[#3D392F] mb-1">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  "w-full rounded-xl border-2 border-[#302D24]/25 bg-white min-h-14 px-4 py-3 text-base text-[#302D24] placeholder:text-[#6E675A]/60 transition-[border-color,box-shadow] focus:outline-none focus:ring-2 focus:ring-[#B75D29]/30 focus:border-[#B75D29]";
