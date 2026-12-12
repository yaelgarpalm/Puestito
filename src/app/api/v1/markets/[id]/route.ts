import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, getPrincipalFromRequest, canAccessMarket } from "@/lib/api";
import { audit } from "@/lib/audit";
import { verifyCsrf } from "@/lib/security";
import { MarketStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  imageUrl: z.string().url().nullable().optional().or(z.literal("")),
  hours: z.record(z.string(), z.object({ open: z.string(), close: z.string() })).nullable().optional(),
  settings: z.record(z.string(), z.unknown()).nullable().optional(),
  status: z.nativeEnum(MarketStatus).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const principal = await getPrincipalFromRequest(req);
  const isPrivileged = !!principal && canAccessMarket(principal, id);
  const market = await prisma.market.findUnique({
    where: { id },
    include: {
      organization: { select: { id: true, name: true } },
      // Correos del equipo del mercado: solo para quien opera ese mercado.
      ...(isPrivileged ? { members: { include: { user: { select: { id: true, name: true, email: true } } } } } : {}),
      categories: true,
      _count: { select: { stalls: true } },
    },
  });
  if (!market || (market.status !== "ACTIVE" && !isPrivileged)) return fail("Mercado no encontrado", 404);
  return ok({ market });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "market:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { data, error } = await parseBody(req, patchSchema);
  if (error) return error;

  const { hours, settings, ...rest } = data;
  const market = await prisma.market.update({
    where: { id },
    data: {
      ...rest,
      hours: hours === null ? Prisma.JsonNull : (hours as Prisma.InputJsonValue | undefined),
      settings: settings === null ? Prisma.JsonNull : (settings as Prisma.InputJsonValue | undefined),
    },
  });
  await audit({
    actorId: auth.principal.userId,
    marketId: id,
    organizationId: market.organizationId,
    action: "market.update",
    entityType: "Market",
    entityId: id,
    metadata: data,
  });
  return ok({ market });
}
