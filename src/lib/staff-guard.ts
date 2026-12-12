/**
 * Decide a dónde mandar a alguien que entra a /admin o /puesto según su sesión.
 * Función pura (sin dependencias) para poder usarla en el proxy y probarla aparte.
 * La API vuelve a validar todo en servidor; esto solo evita pantallas que no le tocan.
 */

/** Roles que usan el panel /admin (igual que ADMIN_PANEL_ROLES en lib/authz). */
export const ADMIN_PANEL_ROLES = ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"];

const STAFF_PUBLIC = /^\/puesto\/(login|registro)(\/|$)/;

/** Pantallas que un teléfono en modo ayudante sí puede abrir. */
const HELPER_ALLOWED = /^\/puesto\/(cobrar-rapido|cobrar|pedidos|ayudante)(\/|$)/;
export const HELPER_HOME = "/puesto/cobrar-rapido";

export interface StaffToken {
  puestitoUserId?: string;
  puestitoRoles?: string;
  puestitoStallIds?: string[];
  puestitoHelperMode?: boolean;
}

/** Devuelve la ruta a la que hay que redirigir, o null si puede pasar. */
export function staffRedirect(pathname: string, token: StaffToken | null): string | null {
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isPuesto = pathname === "/puesto" || pathname.startsWith("/puesto/");
  if ((!isAdmin && !isPuesto) || STAFF_PUBLIC.test(pathname)) return null;

  if (!token?.puestitoUserId) return `/puesto/login?callbackUrl=${encodeURIComponent(pathname)}`;
  // Sesiones iniciadas antes de guardar el alcance en el token: las valida el panel y la API.
  if (!Array.isArray(token.puestitoStallIds)) return null;

  const roles = (token.puestitoRoles ?? "").split(",").filter(Boolean);
  const isSuper = roles.includes("SUPER_ADMIN");
  const isAdminRole = roles.some((r) => ADMIN_PANEL_ROLES.includes(r));

  if (token.puestitoHelperMode === true) return isPuesto && HELPER_ALLOWED.test(pathname) ? null : HELPER_HOME;
  if (isAdmin && !isAdminRole) return "/puesto";
  if (isPuesto && !isSuper && token.puestitoStallIds.length === 0) return isAdminRole ? "/admin" : "/mercados";
  return null;
}
