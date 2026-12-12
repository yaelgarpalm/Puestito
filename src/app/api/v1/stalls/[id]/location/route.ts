import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePrincipalFromRequest } from "@/lib/api";
import { audit } from "@/lib/audit";
import { hasPermission } from "@/lib/authz";
import { requireSameOrigin, verifyCsrf } from "@/lib/security";
import { distanceMeters, MAX_STALL_DISTANCE_M } from "@/lib/geo";
import type { PuestitoPrincipal } from "@/lib/authz";

export const dynamic = "force-dynamic";

/** Solo el comerciante del puesto o alguien con stall:write. */
function canEdit(principal: PuestitoPrincipal, stallId: string) {
  const isAdmin = hasPermission(principal.roles, "stall:write");
  const isOwn = principal.roles.includes("MERCHANT") && principal.stallIds.includes(stallId);
  return { allowed: isAdmin || isOwn, isAdmin };
}

const num = (v: unknown) => (v == null ? null : Number(v));

/**
 * GET /api/v1/stalls/[id]/location
 * Datos para que el comerciante marque su puesto: su ubicación actual,
 * la del mercado, los puestos vecinos ya ubicados y los pasillos existentes.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const originError = requireSameOrigin(req);
  if (originError) return originError;
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!canEdit(auth.principal, id).allowed) return fail("Permiso insuficiente", 403);

  const stall = await prisma.stall.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      name: true,
      zone: true,
      latitude: true,
      longitude: true,
      market: { select: { id: true, name: true, latitude: true, longitude: true } },
    },
  });
  if (!stall) return fail("Puesto no encontrado", 404);

  const others = await prisma.stall.findMany({
    where: { marketId: stall.market.id, id: { not: id }, status: "ACTIVE" },
    select: { id: true, number: true, name: true, zone: true, latitude: true, longitude: true },
    orderBy: { number: "asc" },
  });

  const zones = [...new Set([stall.zone, ...others.map((o) => o.zone)].filter((z): z is string => !!z))].sort();

  return ok({
    stall: { id: stall.id, number: stall.number, name: stall.name, zone: stall.zone, lat: num(stall.latitude), lng: num(stall.longitude) },
    market: { name: stall.market.name, lat: num(stall.market.latitude), lng: num(stall.market.longitude) },
    neighbors: others
      .filter((o) => o.latitude != null && o.longitude != null)
      .map((o) => ({ id: o.id, number: o.number, name: o.name, lat: num(o.latitude)!, lng: num(o.longitude)! })),
    zones,
    maxDistance: MAX_STALL_DISTANCE_M,
  });
}

const patchSchema = z
  .object({
    zone: z.string().trim().max(60).nullable(),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .refine((d) => (d.latitude == null) === (d.longitude == null), {
    message: "Latitud y longitud van juntas",
  });

/** PATCH /api/v1/stalls/[id]/location — guarda el pin y el pasillo del puesto. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const originError = requireSameOrigin(req);
  if (originError) return originError;
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { allowed, isAdmin } = canEdit(auth.principal, id);
  if (!allowed) return fail("Permiso insuficiente", 403);

  const { data, error } = await parseBody(req, patchSchema);
  if (error) return error;

  const stall = await prisma.stall.findUnique({
    where: { id },
    select: { marketId: true, market: { select: { latitude: true, longitude: true } } },
  });
  if (!stall) return fail("Puesto no encontrado", 404);

  // Regla de negocio: el comerciante solo puede ubicar su puesto dentro de su mercado.
  if (!isAdmin && data.latitude != null && data.longitude != null) {
    const mLat = num(stall.market.latitude);
    const mLng = num(stall.market.longitude);
    if (mLat == null || mLng == null) {
      return fail("Tu mercado aún no tiene ubicación. Pide al administrador que la registre.", 409);
    }
    const d = distanceMeters({ lat: mLat, lng: mLng }, { lat: data.latitude, lng: data.longitude });
    if (d > MAX_STALL_DISTANCE_M) {
      return fail(`El punto queda a ${Math.round(d)} m del mercado. Marca tu puesto dentro del mercado.`, 422);
    }
  }

  const updated = await prisma.stall.update({
    where: { id },
    data: { zone: data.zone || null, latitude: data.latitude, longitude: data.longitude },
    select: { id: true, zone: true, latitude: true, longitude: true },
  });

  await audit({
    actorId: auth.principal.userId,
    marketId: stall.marketId,
    action: "stall.location.update",
    entityType: "Stall",
    entityId: id,
    metadata: data,
  });

  return ok({ stall: { id: updated.id, zone: updated.zone, lat: num(updated.latitude), lng: num(updated.longitude) } });
}
