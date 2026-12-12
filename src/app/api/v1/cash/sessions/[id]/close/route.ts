import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { audit } from "@/lib/audit";
import { verifyCsrf } from "@/lib/security";
import { CashSessionStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const closeSchema = z.object({
  countedCash: z.number().min(0),
  closingNotes: z.string().max(500).optional(),
});

/**
 * POST /api/v1/cash/sessions/[id]/close — corte de caja.
 * Separa efectivo físico de pagos CoDi; nunca mezcla ambos.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "cash:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { data, error } = await parseBody(req, closeSchema);
  if (error) return error;

  const session = await prisma.cashSession.findUnique({
    where: { id },
    include: { movements: true },
  });
  if (!session || !canAccessStall(auth.principal, session.stallId) || session.status !== CashSessionStatus.OPEN) {
    return fail("Sesión no encontrada o ya cerrada", 409);
  }

  // Totales por método: solo movimientos de la sesión
  let cashIn = new Prisma.Decimal(0);
  let cashOut = new Prisma.Decimal(0);
  let codiTotal = new Prisma.Decimal(0);
  let mixedTotal = new Prisma.Decimal(0);
  let refunds = new Prisma.Decimal(0);
  let expenses = new Prisma.Decimal(0);
  let operations = 0;

  const uniqueSales = new Set<string>();
  for (const m of session.movements) {
    const signed = m.type === "CASH_OUT" || m.type === "REFUND" ? m.amount.neg() : m.amount;
    if (m.type === "SALE") {
      uniqueSales.add(m.saleId ?? m.id);
      if (m.method === "CASH") cashIn = cashIn.plus(m.amount);
      else if (m.method === "CODI") codiTotal = codiTotal.plus(m.amount);
      else if (m.method === "MIXED") mixedTotal = mixedTotal.plus(m.amount);
      operations++;
    } else if (m.type === "CASH_IN" || m.type === "ADJUSTMENT") {
      cashIn = cashIn.plus(m.amount);
    } else if (m.type === "CASH_OUT") {
      cashOut = cashOut.plus(m.amount);
      expenses = expenses.plus(m.amount);
    } else if (m.type === "REFUND") {
      refunds = refunds.plus(m.amount);
      cashOut = cashOut.plus(m.amount);
    }
    void signed;
  }

  // Efectivo esperado = fondo inicial + entradas efectivo − salidas efectivo
  const expectedCash = session.openingFloat
    .plus(cashIn)
    .minus(cashOut);
  const counted = new Prisma.Decimal(String(data.countedCash));
  const difference = counted.minus(expectedCash);

  const result = await prisma.$transaction(async (tx) => {
    const closed = await tx.cashSession.update({
      where: { id },
      data: {
        status: CashSessionStatus.CLOSED,
        closedAt: new Date(),
        closedById: auth.principal.userId,
        expectedCash,
        countedCash: counted,
        difference,
        closingNotes: data.closingNotes,
      },
    });
    const closing = await tx.cashClosing.create({
      data: {
        cashSessionId: id,
        cashSales: cashIn,
        codiSales: codiTotal,
        mixedSales: mixedTotal,
        refunds,
        expenses,
        expectedCash,
        countedCash: counted,
        difference,
        report: {
          operations,
          openingFloat: session.openingFloat.toString(),
        },
      },
    });
    return { session: closed, closing };
  });

  await audit({
    actorId: auth.principal.userId,
    action: "cash.close",
    entityType: "CashSession",
    entityId: id,
    metadata: { expectedCash: expectedCash.toString(), countedCash: counted.toString(), difference: difference.toString() },
  });

  return ok(result);
}
