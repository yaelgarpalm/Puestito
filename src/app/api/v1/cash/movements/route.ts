import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { audit } from "@/lib/audit";
import { verifyCsrf } from "@/lib/security";
import { Prisma, MovementType } from "@prisma/client";

export const dynamic = "force-dynamic";

const schema = z.object({
  cashSessionId: z.string(),
  type: z.enum(["CASH_IN", "CASH_OUT", "ADJUSTMENT"]),
  amount: z.number().positive(),
  description: z.string().max(300).optional(),
});

/** POST /api/v1/cash/movements — entradas/salidas/retiros de efectivo */
export async function POST(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "cash:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { data, error } = await parseBody(req, schema);
  if (error) return error;

  const session = await prisma.cashSession.findUnique({
    where: { id: data.cashSessionId },
  });
  if (!session || !canAccessStall(auth.principal, session.stallId) || session.status !== "OPEN") {
    return fail("Sesión de caja no abierta", 409);
  }

  // Solo efectivo físico se mueve manualmente; CoDi nunca entra por aquí.
  const movement = await prisma.cashMovement.create({
    data: {
      cashSessionId: session.id,
      type: data.type as MovementType,
      amount: new Prisma.Decimal(String(data.amount)),
      method: "CASH",
      description: data.description,
      createdById: auth.principal.userId,
    },
  });

  await audit({
    actorId: auth.principal.userId,
    action: `cash.${data.type.toLowerCase()}`,
    entityType: "CashMovement",
    entityId: movement.id,
    metadata: { amount: data.amount, sessionId: session.id },
  });
  return ok({ movement }, { status: 201 });
}
