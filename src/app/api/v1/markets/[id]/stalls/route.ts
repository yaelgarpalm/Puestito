import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, requirePrincipalFromRequest, canAccessMarket } from "@/lib/api";
import { audit } from "@/lib/audit";
import { verifyCsrf } from "@/lib/security";
import { StallStatus, Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const stallSchema = z.object({
  number: z.string().min(1).max(20),
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  categoryId: z.string().optional(),
  locationId: z.string().optional(),
  photoUrl: z.string().url().optional().or(z.literal("")),
  merchantEmail: z.string().email().optional(), // invitación rápida por correo
  merchantName: z.string().max(120).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  // Incluye contacto de comerciantes y estado CoDi: solo para quien opera el mercado.
  if (!canAccessMarket(auth.principal, id)) return fail("Permiso insuficiente", 403);
  const stalls = await prisma.stall.findMany({
    where: { marketId: id },
    include: {
      category: { select: { id: true, name: true } },
      location: { select: { id: true, name: true } },
      merchant: {
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          bankAccounts: { select: { id: true, codiStatus: true, clabeLast4: true, isDefault: true } },
        },
      },
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      _count: { select: { products: true, sales: true } },
    },
    orderBy: { number: "asc" },
  });
  return ok({ stalls });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "stall:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id: marketId } = await params;
  const { data, error } = await parseBody(req, stallSchema);
  if (error) return error;

  const market = await prisma.market.findUnique({ where: { id: marketId } });
  if (!market) return fail("Mercado no encontrado", 404);

  const stall = await prisma.stall.create({
    data: {
      marketId,
      number: data.number,
      name: data.name,
      description: data.description,
      categoryId: data.categoryId || null,
      locationId: data.locationId || null,
      photoUrl: data.photoUrl || null,
      status: StallStatus.PENDING,
    },
  });

  // Invitación rápida: si se envía correo, crear/buscar usuario y asignar como merchant
  if (data.merchantEmail) {
    const email = data.merchantEmail.toLowerCase().trim();
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      // Usuario pendiente: se crea con password aleatoria; el flujo de
      // invitación (token) le permitirá definirla. Por ahora se registra
      // la membresía para un usuario existente o se omite.
      user = null;
    }
    if (user) {
      await prisma.stallMember.create({
        data: { stallId: stall.id, userId: user.id, role: Role.MERCHANT },
      });
      await prisma.merchant.create({
        data: { stallId: stall.id, userId: user.id, legalName: data.merchantName },
      });
    }
  }

  await audit({
    actorId: auth.principal.userId,
    marketId,
    organizationId: market.organizationId,
    action: "stall.create",
    entityType: "Stall",
    entityId: stall.id,
  });
  return ok({ stall }, { status: 201 });
}
