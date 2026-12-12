import { Role, User } from "@prisma/client";

/**
 * RBAC de Puestito. Los permisos se evalúan SIEMPRE en servidor.
 * Formato: "recurso:accion".
 */

const ALL_PERMISSIONS = [
  "org:read", "org:write",
  "market:read", "market:write", "market:delete",
  "stall:read", "stall:write", "stall:delete",
  "merchant:read", "merchant:write",
  "product:read", "product:write", "product:delete",
  "inventory:read", "inventory:write",
  "sale:read", "sale:write", "sale:refund",
  "order:read", "order:write",
  "payment:read", "payment:write",
  "cash:read", "cash:write",
  "report:read",
  "analytics:read",
  "user:invite", "user:manage",
  "settings:write",
] as const;

type Permission = (typeof ALL_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: [...ALL_PERMISSIONS],
  ORGANIZATION_ADMIN: [
    "org:read", "org:write",
    "market:read", "market:write", "market:delete",
    "stall:read", "stall:write", "stall:delete",
    "merchant:read", "merchant:write",
    "product:read", "product:write", "product:delete",
    "inventory:read", "inventory:write",
    "sale:read", "sale:refund",
    "order:read", "order:write",
    "payment:read",
    "cash:read",
    "report:read", "analytics:read",
    "user:invite", "user:manage",
    "settings:write",
  ],
  MARKET_ADMIN: [
    "market:read", "market:write",
    "stall:read", "stall:write", "stall:delete",
    "merchant:read", "merchant:write",
    "product:read", "product:write", "product:delete",
    "inventory:read", "inventory:write",
    "sale:read", "sale:refund",
    "order:read", "order:write",
    "payment:read",
    "cash:read",
    "report:read", "analytics:read",
    "user:invite",
  ],
  MARKET_SUPERVISOR: [
    "market:read", "stall:read", "merchant:read",
    "order:read",
    "product:read", "inventory:read",
    "sale:read", "payment:read", "cash:read",
    "report:read", "analytics:read",
  ],
  MERCHANT: [
    "stall:read", "product:read", "product:write",
    "inventory:read", "inventory:write",
    "sale:read", "sale:write",
    "order:read", "order:write",
    "payment:read", "payment:write",
    "cash:read", "cash:write",
    "report:read",
  ],
  CASHIER: [
    "stall:read", "product:read",
    "inventory:read",
    "sale:read", "sale:write",
    "order:read", "order:write",
    "payment:read", "payment:write",
    "cash:read", "cash:write",
  ],
  ANALYST: [
    "market:read", "stall:read", "merchant:read",
    "product:read", "sale:read", "order:read", "payment:read",
    "report:read", "analytics:read",
  ],
  CUSTOMER: [],
};

export function permissionsForRoles(roles: Role[]): Set<string> {
  const set = new Set<string>();
  for (const role of roles) {
    for (const p of ROLE_PERMISSIONS[role] ?? []) set.add(p);
  }
  return set;
}

export function hasPermission(roles: Role[], permission: Permission | string): boolean {
  return permissionsForRoles(roles).has(permission);
}

/** Permiso efectivo de un principal: el de sus roles más los permisos extra del usuario. */
export function principalCan(principal: PuestitoPrincipal, permission: Permission | string): boolean {
  if (principal.helperMode) return principal.permissions.includes(permission);
  return principal.isSuperAdmin || hasPermission(principal.roles, permission) || principal.permissions.includes(permission);
}

/** Orden de jerarquía: el primer rol que tenga el usuario es su "rol principal". */
const ROLE_RANK: Role[] = [
  "SUPER_ADMIN",
  "ORGANIZATION_ADMIN",
  "MARKET_ADMIN",
  "MARKET_SUPERVISOR",
  "ANALYST",
  "MERCHANT",
  "CASHIER",
  "CUSTOMER",
];

export function primaryRole(roles: readonly string[]): Role | null {
  return ROLE_RANK.find((r) => roles.includes(r)) ?? null;
}

/** Roles que usan el panel de administración (/admin). */
export const ADMIN_PANEL_ROLES: Role[] = ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"];

/** Roles que puede tener un usuario dentro de un mercado/puesto concreto. */
export const SCOPED_ROLES: Role[] = [
  "MARKET_ADMIN",
  "MARKET_SUPERVISOR",
  "MERCHANT",
  "CASHIER",
  "ANALYST",
];

export interface PuestitoPrincipal {
  userId: string;
  email: string;
  name: string;
  roles: Role[];
  organizationIds: string[];
  marketIds: string[]; // mercados donde tiene membresía con rol operativo
  stallIds: string[];  // puestos donde es miembro
  /** Permisos extra asignados al usuario (además de los de sus roles). */
  permissions: string[];
  isSuperAdmin: boolean;
  /** El teléfono está en modo ayudante: solo cobra, no ve totales, no cierra caja ni cambia precios. */
  helperMode?: boolean;
}

/**
 * Permisos del modo ayudante. Se aplican en servidor a partir de la sesión firmada,
 * así que ocultar botones no es la única barrera: la API los niega aunque se llame directo.
 * Sin "sale:read" (listas y totales), sin "report:read", sin "cash:write" (abrir/cerrar caja)
 * y sin "product:write" (precios).
 */
export const HELPER_PERMISSIONS = [
  "stall:read",
  "product:read",
  "inventory:read",
  "sale:write",
  "payment:read",
  "payment:write",
  "order:read",
] as const;

export function applyHelperMode(p: PuestitoPrincipal): PuestitoPrincipal {
  return { ...p, roles: [], permissions: [...HELPER_PERMISSIONS], isSuperAdmin: false, helperMode: true };
}

export function principalFromUser(
  user: User & {
    roles?: { role: Role }[];
    memberships?: { organizationId: string }[];
    marketMemberships?: { marketId: string }[];
    stallMemberships?: { stallId: string }[];
  },
): PuestitoPrincipal {
  const roles = (user.roles ?? []).map((r) => r.role);
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    roles,
    organizationIds: (user.memberships ?? []).map((m) => m.organizationId),
    marketIds: (user.marketMemberships ?? []).map((m) => m.marketId),
    stallIds: (user.stallMemberships ?? []).map((m) => m.stallId),
    permissions: user.permissions ?? [],
    isSuperAdmin: roles.includes("SUPER_ADMIN"),
  };
}

// ─── Alcance (multi-tenant) ──────────────────────────────────────────────

/**
 * Qué datos puede ver el usuario, según su rol y sus membresías:
 * superadmin todo; admins de organización/mercado sus mercados; vendedores y empleados sus puestos.
 */
export interface UserScope {
  userId: string;
  role: Role | null;
  roles: Role[];
  canSeeAll: boolean;
  organizationIds: string[];
  marketIds: string[];
  stallIds: string[];
  /** Mercado principal (el primero), para pantallas de un solo mercado. */
  marketId: string | null;
  /** Puesto principal (el primero), para pantallas de un solo puesto. */
  stallId: string | null;
  permissions: string[];
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Permiso insuficiente") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function scopeFromPrincipal(p: PuestitoPrincipal): UserScope {
  return {
    userId: p.userId,
    role: primaryRole(p.roles),
    roles: p.roles,
    canSeeAll: p.isSuperAdmin,
    organizationIds: p.organizationIds,
    marketIds: p.marketIds,
    stallIds: p.stallIds,
    marketId: p.marketIds[0] ?? null,
    stallId: p.stallIds[0] ?? null,
    permissions: [...new Set([...permissionsForRoles(p.roles), ...p.permissions])],
  };
}

/** Alcance del usuario de la sesión actual (lee la base: roles y membresías al día). Null si no hay sesión. */
export async function getUserScope(): Promise<UserScope | null> {
  // Import diferido: api.ts importa este módulo.
  const { getPrincipal } = await import("@/lib/api");
  const principal = await getPrincipal();
  return principal ? scopeFromPrincipal(principal) : null;
}

type Where = Record<string, unknown>;

/**
 * Filtro de Prisma acotado al alcance del usuario.
 * - Superadmin: solo `extraWhere`.
 * - Admin de organización: mercados de sus organizaciones.
 * - Admin/supervisor/analista de mercado: sus mercados.
 * - Vendedor/empleado: sus puestos.
 * Sin alcance devuelve un filtro que no encuentra nada.
 * Usa `fields` si el modelo nombra distinto sus columnas (p. ej. `{ stall: "id" }` en Stall).
 */
export function scopeWhere<T extends Where>(
  scope: UserScope,
  extraWhere: T = {} as T,
  fields: { stall?: string; market?: string } = {},
): T | (T & { AND: Where[] }) {
  if (scope.canSeeAll) return extraWhere;
  const stallField = fields.stall ?? "stallId";
  const marketField = fields.market ?? "marketId";

  let filter: Where;
  if (scope.roles.includes("ORGANIZATION_ADMIN") && scope.organizationIds.length) {
    filter = fields.market === "id"
      ? { organizationId: { in: scope.organizationIds } }
      : { market: { organizationId: { in: scope.organizationIds } } };
  } else if (scope.marketIds.length && scope.roles.some((r) => r === "MARKET_ADMIN" || r === "MARKET_SUPERVISOR" || r === "ANALYST")) {
    filter = { [marketField]: { in: scope.marketIds } };
  } else {
    filter = { [stallField]: { in: scope.stallIds } };
  }
  return { ...extraWhere, AND: [...((extraWhere.AND as Where[] | undefined) ?? []), filter] };
}

/** Lanza ForbiddenError si el usuario no tiene el permiso (el superadmin siempre pasa). */
export function requirePermission(scope: UserScope, permission: Permission | string): void {
  if (scope.canSeeAll) return;
  if (!scope.permissions.includes(permission)) throw new ForbiddenError();
}
