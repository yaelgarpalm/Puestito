import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePrincipalFromRequest, getPrincipalFromRequest, canAccessStall } from "@/lib/api";
import { audit } from "@/lib/audit";
import { hasPermission } from "@/lib/authz";
import { verifyCsrf } from "@/lib/security";
import { StallStatus, Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  number: z.string().min(1).max(20).optional(),
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  locationId: z.string().nullable().optional(),
  photoUrl: z.string().url().nullable().optional().or(z.literal("")),
  status: z.nativeEnum(StallStatus).optional(),
  assignMerchantUserId: z.string().optional(),
  // Ubicación en el mapa/croquis y promoción visible en storefront
  zone: z.string().max(60).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  promotion: z.string().max(140).nullable().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const principal = await getPrincipalFromRequest(req);
  const isPrivileged = !!principal && canAccessStall(principal, id);

  // Datos públicos: lo que ya se muestra en la ficha del puesto. Nunca contacto ni datos bancarios.
  const stall = await prisma.stall.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      name: true,
      description: true,
      photoUrl: true,
      status: true,
      zone: true,
      promotion: true,
      latitude: true,
      longitude: true,
      marketId: true,
      market: { select: { id: true, name: true, address: true, organization: { select: { id: true, name: true } } } },
      category: { select: { id: true, name: true } },
      location: { select: { id: true, name: true, latitude: true, longitude: true } },
      merchant: { select: { user: { select: { name: true } } } },
      _count: { select: { products: { where: { status: "ACTIVE" } } } },
    },
  });
  // Un puesto no activo solo lo ve su dueño o un administrador.
  if (!stall || (stall.status !== "ACTIVE" && !isPrivileged)) return fail("Puesto no encontrado", 404);
  if (!isPrivileged) return ok({ stall });

  // Dueño del puesto o administrador: contacto y estado de la cuenta CoDi,
  // sin CLABE cifrada, RFC ni identificadores de PEY.
  const privateData = await prisma.stall.findUnique({
    where: { id },
    select: {
      merchant: {
        select: {
          id: true,
          user: { select: { id: true, name: true, email: true, phone: true } },
          bankAccounts: {
            select: { id: true, bankName: true, holderName: true, clabeLast4: true, codiStatus: true, isDefault: true },
          },
        },
      },
      members: { select: { role: true, user: { select: { id: true, name: true, email: true } } } },
    },
  });
  return ok({ stall: { ...stall, ...privateData } });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { data, error } = await parseBody(req, patchSchema);
  if (error) return error;

  const canWrite = hasPermission(auth.principal.roles, "stall:write");
  const isOwnMerchant =
    auth.principal.roles.includes("MERCHANT") && auth.principal.stallIds.includes(id);
  if (!canWrite && !isOwnMerchant) return fail("Permiso insuficiente", 403);

  // El comerciante solo puede editar la promoción y descripción de su puesto;
  // ubicación, estado y demás campos requieren stall:write (admin).
  const updates = canWrite
    ? data
    : {
        promotion: data.promotion,
        description: data.description,
      };

  const { assignMerchantUserId, ...fields } = updates as typeof data & {
    promotion?: string | null;
    description?: string | null;
  };
  const stall = await prisma.stall.update({
    where: { id },
    data: {
      ...fields,
      photoUrl: fields.photoUrl === "" ? null : fields.photoUrl,
    },
  });

  if (canWrite && assignMerchantUserId) {
    const user = await prisma.user.findUnique({ where: { id: assignMerchantUserId } });
    if (user) {
      await prisma.stallMember.upsert({
        where: { stallId_userId: { stallId: id, userId: user.id } },
        create: { stallId: id, userId: user.id, role: Role.MERCHANT },
        update: { role: Role.MERCHANT },
      });
      await prisma.merchant.upsert({
        where: { stallId: id },
        create: { stallId: id, userId: user.id },
        update: { userId: user.id },
      });
      await prisma.stall.update({
        where: { id },
        data: { status: StallStatus.ACTIVE },
      });
    }
  }

  await audit({
    actorId: auth.principal.userId,
    marketId: stall.marketId,
    action: "stall.update",
    entityType: "Stall",
    entityId: id,
    metadata: data,
  });
  return ok({ stall });
}
