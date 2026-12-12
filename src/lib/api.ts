import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ZodSchema } from "zod";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/utils/auth";
import { principalFromUser, PuestitoPrincipal, principalCan, applyHelperMode } from "@/lib/authz";
import { Role } from "@prisma/client";
import { verifyMobileAccessToken, getMobilePrincipal } from "@/lib/jwt";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

export async function parseBody<S extends ZodSchema>(req: Request, schema: S) {
  // Verificar Content-Type
  const contentType = req.headers.get("content-type");
  if (!contentType || !contentType.includes("application/json")) {
    return { error: fail("Content-Type debe ser application/json", 415) };
  }

  const json = await req.json().catch(() => null);
  if (!json) {
    return { error: fail("Cuerpo de la solicitud inválido", 400) };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { error: fail("Datos inválidos", 422, { issues: parsed.error.issues }) };
  }

  return { data: parsed.data as S extends ZodSchema<infer O> ? O : never };
}

/**
 * Sanea strings para prevenir ataques de inyección básicos.
 * Elimina caracteres peligrosos mientras preserva caracteres Unicode válidos.
 */
export function sanitizeString(input: string): string {
  return input
    .replace(/[\x00-\x1F\x7F]/g, "") // Eliminar caracteres de control
    .trim()
    .slice(0, 10000); // Limitar longitud
}

/**
 * Sanea un objeto recursivamente, aplicando sanitizeString a todos los strings.
 */
export function sanitizeObject<T>(obj: T): T {
  if (typeof obj === "string") {
    return sanitizeString(obj) as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item)) as T;
  }
  if (obj && typeof obj === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[sanitizeString(key)] = sanitizeObject(value);
    }
    return sanitized as T;
  }
  return obj;
}

/** Devuelve el principal Puestito autenticado o null (para rutas públicas- staff). */
export async function getPrincipal(): Promise<PuestitoPrincipal | null> {
  const session = await getServerSession(authOptions);
  const puestitoUserId = session?.puestito?.userId;
  if (!puestitoUserId) return null;

  const user = await prisma.user.findUnique({
    where: { id: puestitoUserId },
    include: {
      roles: true,
      memberships: true,
      marketMemberships: true,
      stallMemberships: true,
    },
  });
  if (!user || !user.isActive) return null;
  const principal = principalFromUser(user);
  return session?.puestito?.helperMode ? applyHelperMode(principal) : principal;
}

/** Obtiene principal desde Bearer token (móvil) o cookie (web) */
export async function getPrincipalFromRequest(req: Request): Promise<PuestitoPrincipal | null> {
  // 1. Intentar Bearer token (móvil)
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const payload = await verifyMobileAccessToken(token);
    if (payload && payload.type === "access") {
      const principal = await getMobilePrincipal(payload.sub);
      if (principal) return principal;
    }
  }

  // 2. Fallback: cookie NextAuth (web)
  return getPrincipal();
}

/** Requiere principal desde request (Bearer o cookie) */
export async function requirePrincipalFromRequest(req: Request): Promise<
  { principal: PuestitoPrincipal } | { response: NextResponse }
> {
  const principal = await getPrincipalFromRequest(req);
  if (!principal) return { response: fail("No autenticado", 401) };
  return { principal };
}

/** Requiere permiso desde request (Bearer o cookie) */
export async function requirePermissionFromRequest(
  req: Request,
  permission: string,
): Promise<{ principal: PuestitoPrincipal } | { response: NextResponse }> {
  const result = await requirePrincipalFromRequest(req);
  if ("response" in result) return result;
  if (!principalCan(result.principal, permission)) {
    return { response: fail("Permiso insuficiente", 403) };
  }
  return result;
}

export async function requirePrincipal(): Promise<
  { principal: PuestitoPrincipal } | { response: NextResponse }
> {
  const principal = await getPrincipal();
  if (!principal) return { response: fail("No autenticado", 401) };
  return { principal };
}

export async function requirePermission(
  permission: string,
): Promise<{ principal: PuestitoPrincipal } | { response: NextResponse }> {
  const result = await requirePrincipal();
  if ("response" in result) return result;
  if (!principalCan(result.principal, permission)) {
    return { response: fail("Permiso insuficiente", 403) };
  }
  return result;
}

/** Carga el rol del usuario dentro de un mercado (para scoping). */
export async function roleInMarket(userId: string, marketId: string): Promise<Role | null> {
  const m = await prisma.marketMember.findUnique({
    where: { marketId_userId: { marketId, userId } },
    select: { role: true },
  });
  if (m) return m.role;
  // Si es admin de la org dueña del mercado
  const market = await prisma.market.findUnique({
    where: { id: marketId },
    select: { organizationId: true },
  });
  if (!market) return null;
  const om = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: { organizationId: market.organizationId, userId },
    },
    select: { role: true },
  });
  return om?.role ?? null;
}

/**
 * Verifica si el principal tiene acceso a un stall específico.
 * Los admins (SUPER_ADMIN, ORGANIZATION_ADMIN, MARKET_ADMIN) tienen acceso total.
 * Los demás roles solo ven sus propios stalls.
 */
export function canAccessStall(principal: PuestitoPrincipal, stallId: string): boolean {
  if (principal.isSuperAdmin) return true;
  if (principal.roles.some((r) => ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r))) {
    return true;
  }
  return principal.stallIds.includes(stallId);
}

/**
 * Verifica si el principal tiene acceso a un market específico.
 */
export function canAccessMarket(principal: PuestitoPrincipal, marketId: string): boolean {
  if (principal.isSuperAdmin) return true;
  if (principal.roles.some((r) => ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r))) {
    return true;
  }
  return principal.marketIds.includes(marketId);
}

/**
 * Filtra una lista de stallIds para que solo incluya los que el principal puede acceder.
 */
export function filterAccessibleStalls(principal: PuestitoPrincipal, stallIds: string[]): string[] {
  if (principal.isSuperAdmin || principal.roles.some((r) => ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r))) {
    return stallIds;
  }
  return stallIds.filter((id) => principal.stallIds.includes(id));
}
