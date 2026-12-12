import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { createSale, CreateSaleInput } from "@/modules/sales/service";
import { verifyCsrf } from "@/lib/security";

export const dynamic = "force-dynamic";

const itemSchema = z.object({
  productId: z.string().optional(),
  name: z.string().min(1).max(160),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).optional(),
  notes: z.string().max(300).optional(),
});

const saleSchema = z.object({
  stallId: z.string(),
  items: z.array(itemSchema).min(1).max(100),
  discountTotal: z.number().min(0).optional(),
  notes: z.string().max(500).optional(),
  paymentMethod: z.enum(["CASH", "CODI", "MIXED", "CARD"]),
  customerId: z.string().optional(),
  cashAmount: z.number().min(0).optional(),
  codiAmount: z.number().min(0).optional(),
  isDemo: z.boolean().optional(),
  idempotencyKey: z.string().max(120).optional(),
  /** Venta registrada sin conexión: hora real en que se hizo (ISO). */
  occurredAt: z.string().datetime().optional(),
  /** Total que vio el vendedor (solo para avisar si cambió el precio). */
  clientTotal: z.number().min(0).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "sale:read");
  if ("response" in auth) return auth.response;

  const params = req.nextUrl.searchParams;
  const stallId = params.get("stallId");
  const status = params.get("status");
  const from = params.get("from");
  const to = params.get("to");
  const take = Math.min(Number(params.get("take") ?? 50), 200);

  // Validar acceso al stallId si se proporciona
  if (stallId && !canAccessStall(auth.principal, stallId)) {
    return fail("Sin acceso a ese puesto", 403);
  }

  const sales = await prisma.sale.findMany({
    where: {
      ...(stallId ? { stallId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
      // Scoping: merchants solo ven sus ventas
      ...(!auth.principal.isSuperAdmin &&
      !auth.principal.roles.some((r) =>
        ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r),
      )
        ? { stallId: { in: auth.principal.stallIds } }
        : {}),
    },
    include: {
      stall: { select: { id: true, number: true, name: true } },
      items: true,
      payments: { select: { id: true, method: true, status: true, amount: true, provider: true, externalId: true } },
    },
    orderBy: { createdAt: "desc" },
    take,
  });
  return ok({ sales });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "sale:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { data, error } = await parseBody(req, saleSchema);
  if (error) return error;

  // Validar acceso al stallId
  if (!canAccessStall(auth.principal, data.stallId)) {
    return fail("Sin acceso a ese puesto", 403);
  }

  try {
    const input: CreateSaleInput = {
      ...data,
      occurredAt: data.occurredAt ? new Date(data.occurredAt) : undefined,
    };
    const result = await createSale(input, auth.principal.userId);
    return ok(result, { status: result.replayed ? 200 : 201 });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Error al crear la venta", 422);
  }
}
