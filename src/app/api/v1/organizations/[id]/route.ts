import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest } from "@/lib/api";
import { audit } from "@/lib/audit";
import { verifyCsrf } from "@/lib/security";
import { OrgStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  status: z.nativeEnum(OrgStatus).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "org:read");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const org = await prisma.organization.findUnique({
    where: { id },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      markets: { include: { _count: { select: { stalls: true } } } },
    },
  });
  if (!org) return fail("Organización no encontrada", 404);
  return ok({ organization: org });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "org:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { data, error } = await parseBody(req, patchSchema);
  if (error) return error;

  const org = await prisma.organization.update({ where: { id }, data });
  await audit({
    actorId: auth.principal.userId,
    organizationId: id,
    action: "organization.update",
    entityType: "Organization",
    entityId: id,
    metadata: data,
  });
  return ok({ organization: org });
}
