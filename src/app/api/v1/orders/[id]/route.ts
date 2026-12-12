import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, getPrincipalFromRequest } from "@/lib/api";
import { verifyCsrf } from "@/lib/security";
import { OrderStatus } from "@prisma/client";

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

const patchSchema = z.object({
  status: z.enum(["CONFIRMED", "READY", "COMPLETED", "CANCELLED", "REJECTED"]),
  /** Al confirmar: en cuántos minutos estará listo (se le muestra al cliente). */
  etaMinutes: z.number().int().min(5).max(240).optional(),
});

/** PATCH /api/v1/orders/[id] — cambio de estado del pedido (comerciante/admin). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionFromRequest(req, "order:write");
  if ("response" in auth) return auth.response;
  const { principal } = auth;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, principal.userId);
  if (csrfError) return csrfError;

  const { id } = await params;
  const { data, error } = await parseBody(req, patchSchema);
  if (error) return error;

  const order = await prisma.marketplaceOrder.findUnique({ where: { id } });
  if (!order) return fail("Pedido no encontrado", 404);

  const isAdmin = principal.roles.some((r) =>
    ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR"].includes(r),
  );
  const inScope =
    isAdmin ||
    principal.stallIds.includes(order.stallId) ||
    principal.marketIds.includes(order.marketId);
  if (!inScope) return fail("Sin acceso a este pedido", 403);

  const next = data.status as OrderStatus;
  if (!TRANSITIONS[order.status].includes(next)) {
    return fail(`No se puede pasar de ${order.status} a ${next}`, 422);
  }

  const updated = await prisma.marketplaceOrder.update({
    where: { id },
    data: {
      status: next,
      ...(next === "CONFIRMED" && data.etaMinutes ? { readyBy: new Date(Date.now() + data.etaMinutes * 60_000) } : {}),
      ...(next === "READY" ? { readyAt: new Date() } : {}),
      // Pedido de tienda pagado en el puesto: al completarse la entrega se
      // considera cobrado si aún estaba UNPAID.
      ...(next === "COMPLETED" && order.paymentStatus === "UNPAID"
        ? { paymentStatus: "PAID" }
        : {}),
    },
    include: { items: true, stall: { select: { number: true, name: true } } },
  });

  // Aviso al cliente con cuenta (los invitados lo ven en su página de seguimiento, que se actualiza sola).
  if ((next === "READY" || next === "CONFIRMED") && updated.customerUserId) {
    await prisma.notification
      .create({
        data: {
          userId: updated.customerUserId,
          stallId: updated.stallId,
          marketId: updated.marketId,
          type: next === "READY" ? "order.ready" : "order.confirmed",
          title: next === "READY" ? `¡Tu pedido ${updated.number} está listo!` : `Tu pedido ${updated.number} fue confirmado`,
          body:
            next === "READY"
              ? `Pasa por él al puesto ${updated.stall.number} (${updated.stall.name}).`
              : updated.readyBy
                ? `Estará listo cerca de las ${updated.readyBy.toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" })}.`
                : "El puesto ya lo está preparando.",
          data: { orderId: updated.id, number: updated.number },
        },
      })
      .catch(() => {});
  }

  return ok(updated);
}

/** GET /api/v1/orders/[id] — detalle del pedido. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getPrincipalFromRequest(req);
  if (!principal) return fail("No autenticado", 401);

  const { id } = await params;
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id },
    include: {
      items: true,
      stall: { select: { id: true, number: true, name: true, marketId: true } },
      market: { select: { id: true, name: true } },
    },
  });
  if (!order) return fail("Pedido no encontrado", 404);

  const isAdmin = principal.roles.some((r) =>
    ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r),
  );
  const inScope =
    isAdmin ||
    principal.stallIds.includes(order.stallId) ||
    principal.marketIds.includes(order.marketId);
  if (!inScope) return fail("Sin acceso a este pedido", 403);

  return ok(order);
}
