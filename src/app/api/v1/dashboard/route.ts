import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail, requirePrincipalFromRequest, canAccessStall } from "@/lib/api";
import { principalCan } from "@/lib/authz";
import { Prisma, SaleStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

function startOfTodayMx() {
  // America/Mexico_City ≈ UTC-6 (sin DST desde 2022)
  const now = new Date();
  const mx = new Date(now.getTime() - 6 * 3600_000);
  mx.setUTCHours(0, 0, 0, 0);
  return new Date(mx.getTime() + 6 * 3600_000);
}
function startOfTomorrowMx() {
  return new Date(startOfTodayMx().getTime() + 24 * 3600_000);
}

/** GET /api/v1/dashboard?stallId= — resumen del día para el vendedor */
export async function GET(req: NextRequest) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;

  const stallId = req.nextUrl.searchParams.get("stallId");
  let effectiveStallIds = auth.principal.stallIds;
  if (stallId) {
    if (!canAccessStall(auth.principal, stallId)) {
      return fail("Sin acceso a ese puesto", 403);
    }
    effectiveStallIds = [stallId];
  }
  if (effectiveStallIds.length === 0) {
    return ok({ stalls: [], today: null });
  }

  // Sin "report:read" (empleado o modo ayudante) solo se entregan los puestos: nada de totales.
  if (!principalCan(auth.principal, "report:read")) {
    const stalls = await prisma.stall.findMany({
      where: { id: { in: effectiveStallIds } },
      select: { id: true, number: true, name: true, status: true },
      orderBy: { number: "asc" },
    });
    return ok({ stalls, today: null, restricted: true });
  }

  const todayStart = startOfTodayMx();
  const tomorrowStart = startOfTomorrowMx();
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 3600_000);

  const baseWhere = {
    stallId: { in: effectiveStallIds },
    status: { in: [SaleStatus.PAID, SaleStatus.PARTIALLY_REFUNDED] as SaleStatus[] },
  };

  const [todayAgg, yesterdayAgg, recentSales, openSession, stalls] = await Promise.all([
    prisma.sale.aggregate({
      where: { ...baseWhere, createdAt: { gte: todayStart, lt: tomorrowStart } },
      _sum: { total: true },
      _count: { id: true },
    }),
    prisma.sale.aggregate({
      where: { ...baseWhere, createdAt: { gte: yesterdayStart, lt: todayStart } },
      _sum: { total: true },
      _count: { id: true },
    }),
    prisma.sale.findMany({
      where: { stallId: { in: effectiveStallIds } },
      include: { payments: { select: { method: true, amount: true, status: true } }, stall: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.cashSession.findFirst({
      where: { stallId: { in: effectiveStallIds }, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    }),
    prisma.stall.findMany({
      where: { id: { in: effectiveStallIds } },
      select: { id: true, number: true, name: true, status: true, marketId: true, promotion: true },
    }),
  ]);

  // Ventas por hora (últimas 12 h), producto estrella de hoy y ayer a la misma hora.
  const now = new Date();
  const hourStart = new Date(now);
  hourStart.setUTCMinutes(0, 0, 0);
  const windowStart = new Date(hourStart.getTime() - 11 * 3600_000);
  const [windowSales, topItems, yesterdaySameTime] = await Promise.all([
    prisma.sale.findMany({
      where: { ...baseWhere, createdAt: { gte: windowStart } },
      select: { total: true, createdAt: true },
    }),
    prisma.saleItem.groupBy({
      by: ["name"],
      where: { sale: { ...baseWhere, createdAt: { gte: todayStart, lt: tomorrowStart } } },
      _count: { _all: true },
      _sum: { total: true },
      orderBy: { _count: { name: "desc" } },
      take: 1,
    }),
    prisma.sale.aggregate({
      where: { ...baseWhere, createdAt: { gte: yesterdayStart, lt: new Date(now.getTime() - 24 * 3600_000) } },
      _sum: { total: true },
    }),
  ]);
  const hourLabel = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", hourCycle: "h23" });
  const hourly = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(windowStart.getTime() + i * 3600_000);
    const end = new Date(start.getTime() + 3600_000);
    const inHour = windowSales.filter((x) => x.createdAt >= start && x.createdAt < end);
    return {
      hour: `${hourLabel.format(start)} h`,
      start: start.toISOString(),
      total: inHour.reduce((acc, x) => acc + Number(x.total), 0),
      count: inHour.length,
    };
  });
  const topProduct = topItems[0]
    ? { name: topItems[0].name, count: topItems[0]._count._all, total: topItems[0]._sum.total?.toString() ?? "0" }
    : null;

  // Desglose por método: pagos confirmados de las ventas de hoy (mismo criterio que el total,
  // así una venta sin señal registrada con su hora real no se cuenta en otro día).
  const payments = await prisma.payment.findMany({
    where: {
      stallId: { in: effectiveStallIds },
      status: "CONFIRMED",
      sale: { ...baseWhere, createdAt: { gte: todayStart, lt: tomorrowStart } },
    },
    select: { method: true, amount: true },
  });
  const byMethod = payments.reduce<Record<string, Prisma.Decimal>>((acc, p) => {
    acc[p.method] = (acc[p.method] ?? new Prisma.Decimal(0)).plus(p.amount);
    return acc;
  }, {});

  return ok({
    stalls,
    openSession,
    today: {
      total: todayAgg._sum.total?.toString() ?? "0",
      count: todayAgg._count.id,
      codi: byMethod.CODI?.toString() ?? "0",
      cash: byMethod.CASH?.toString() ?? "0",
      mixed: byMethod.MIXED?.toString() ?? "0",
      card: byMethod.CARD?.toString() ?? "0",
    },
    hourly,
    topProduct,
    yesterday: {
      total: yesterdayAgg._sum.total?.toString() ?? "0",
      count: yesterdayAgg._count.id,
      sameTime: yesterdaySameTime._sum.total?.toString() ?? "0",
    },
    recentSales,
  });
}
