import { Prisma, PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface CashSummary {
  openingFloat: string;
  cashSales: string;
  cashIn: string;
  expenses: string;
  refunds: string;
  expectedCash: string;
  /** Cobros que NO están en la caja: llegan al banco. */
  codi: string;
  card: string;
  operations: number;
}

/** Resumen de una caja abierta, sin cerrarla: lo que debería haber en efectivo y lo que llegó al banco. */
export async function summarizeCashSession(sessionId: string): Promise<CashSummary | null> {
  const session = await prisma.cashSession.findUnique({ where: { id: sessionId }, include: { movements: true } });
  if (!session) return null;

  let cashSales = new Prisma.Decimal(0);
  let cashIn = new Prisma.Decimal(0);
  let expenses = new Prisma.Decimal(0);
  let refunds = new Prisma.Decimal(0);
  let operations = 0;
  for (const m of session.movements) {
    if (m.type === "SALE") {
      // Igual que el cierre (cash/sessions/[id]/close): solo ventas CASH cuentan como efectivo en caja.
      if (m.method === "CASH") cashSales = cashSales.plus(m.amount);
      operations++;
    } else if (m.type === "CASH_IN" || m.type === "ADJUSTMENT") cashIn = cashIn.plus(m.amount);
    else if (m.type === "CASH_OUT") expenses = expenses.plus(m.amount);
    else if (m.type === "REFUND") refunds = refunds.plus(m.amount);
  }

  const digital = await prisma.payment.groupBy({
    by: ["method"],
    where: {
      stallId: session.stallId,
      status: PaymentStatus.CONFIRMED,
      method: { in: ["CODI", "CARD"] },
      isDemo: false,
      paidAt: { gte: session.openedAt, ...(session.closedAt ? { lte: session.closedAt } : {}) },
    },
    _sum: { amount: true },
  });
  const sumOf = (method: string) => digital.find((d) => d.method === method)?._sum.amount ?? new Prisma.Decimal(0);

  const expectedCash = session.openingFloat.plus(cashSales).plus(cashIn).minus(expenses).minus(refunds);
  return {
    openingFloat: session.openingFloat.toString(),
    cashSales: cashSales.toString(),
    cashIn: cashIn.toString(),
    expenses: expenses.toString(),
    refunds: refunds.toString(),
    expectedCash: expectedCash.toString(),
    codi: sumOf("CODI").toString(),
    card: sumOf("CARD").toString(),
    operations,
  };
}
