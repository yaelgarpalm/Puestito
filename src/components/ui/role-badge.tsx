import clsx from "clsx";

type RoleKey = "SUPERADMIN" | "MARKET_ADMIN" | "STALL_ADMIN" | "STAFF" | "ORG_ADMIN" | "VIEWER";

/** Nombres de rol de la base (enum Role) → los 4 niveles visibles. */
const ALIASES: Record<string, RoleKey> = {
  SUPERADMIN: "SUPERADMIN",
  SUPER_ADMIN: "SUPERADMIN",
  ORGANIZATION_ADMIN: "ORG_ADMIN",
  MARKET_ADMIN: "MARKET_ADMIN",
  MARKET_SUPERVISOR: "MARKET_ADMIN",
  STALL_ADMIN: "STALL_ADMIN",
  MERCHANT: "STALL_ADMIN",
  STAFF: "STAFF",
  CASHIER: "STAFF",
  ANALYST: "VIEWER",
};

const STYLES: Record<RoleKey, { label: string; className: string }> = {
  SUPERADMIN: { label: "Superadmin", className: "bg-purple-50 text-purple-700 border-purple-200" },
  ORG_ADMIN: { label: "Admin. de organización", className: "bg-purple-50 text-purple-700 border-purple-200" },
  MARKET_ADMIN: { label: "Admin. de mercado", className: "bg-blue-50 text-blue-700 border-blue-200" },
  STALL_ADMIN: { label: "Admin. de puesto", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  STAFF: { label: "Empleado", className: "bg-slate-50 text-slate-700 border-slate-200" },
  VIEWER: { label: "Analista", className: "bg-slate-50 text-slate-700 border-slate-200" },
};

const LABEL_OVERRIDES: Record<string, string> = {
  MARKET_SUPERVISOR: "Supervisor de mercado",
};

/** Etiqueta del rol de un usuario (claro, alto contraste, borde sutil). */
export function RoleBadge({ role, className }: { role: string; className?: string }) {
  const key = ALIASES[role.toUpperCase()];
  const style = key ? STYLES[key] : { label: role, className: "bg-slate-50 text-slate-700 border-slate-200" };
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        style.className,
        className,
      )}
    >
      {LABEL_OVERRIDES[role.toUpperCase()] ?? style.label}
    </span>
  );
}

export default RoleBadge;
