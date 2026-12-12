import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, fail, parseBody, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { createStallQr, getOrCreatePermanentQr } from "@/modules/payments/pey/qr";
import { PeyError } from "@/modules/payments/pey/client";
import { prisma } from "@/lib/prisma";
import { verifyCsrf } from "@/lib/security";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  stallId: z.string(),
  saleId: z.string().optional(),
  amount: z.number().min(0),
  concept: z.string().max(40).optional(),
  expiration: z.number().int().min(0).optional(),
  permanent: z.boolean().optional(),
});

/**
 * POST /api/v1/codi/qr — genera QR CoDi.
 * - permanent=true → QR de puesto con monto abierto (NO ligado a una venta).
 * - saleId presente → QR dinámico para esa venta.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "payment:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { data, error } = await parseBody(req, bodySchema);
  if (error) return error;
  if (!canAccessStall(auth.principal, data.stallId)) return fail("Sin acceso a ese puesto", 403);
  if (data.saleId) {
    const sale = await prisma.sale.findUnique({ where: { id: data.saleId }, select: { stallId: true } });
    if (!sale || sale.stallId !== data.stallId) return fail("Venta no encontrada", 404);
  }

  try {
    if (data.permanent) {
      const qr = await getOrCreatePermanentQr(data.stallId, auth.principal.userId);
      return ok({ qr: serializeQr(qr) });
    }

    const stall = await prisma.stall.findUnique({ where: { id: data.stallId } });
    if (!stall) return fail("Puesto no encontrado", 404);

    const concept =
      data.concept ?? `PUESTO ${stall.number} · VENTA`;
    const numRef = String(
      Math.floor(Math.random() * 9_000_000) + 1_000_000,
    ).slice(0, 7);

    const qr = await createStallQr({
      stallId: data.stallId,
      saleId: data.saleId,
      amount: data.amount,
      concept,
      numRef,
      expiration: data.expiration ?? 600,
      generatedById: auth.principal.userId,
    });
    return ok({ qr: serializeQr(qr) });
  } catch (e) {
    if (e instanceof PeyError) {
      // La API key de PEY no tiene una cuenta de pago CoDi vinculada
      // (portal.pey.mx → Desarrollador → API Key). No es un error de código.
      if (e.type === "INVALID_STATE" && /codi/i.test(e.message)) {
        console.error("[pey] API key sin CoDi habilitado", { requestId: e.requestId });
        return fail(
          "Los cobros CoDi aún no están habilitados en la cuenta PEY de Puestito. " +
            "Vincula una cuenta de pago CoDi a la API key en portal.pey.mx.",
          409,
        );
      }
      if (e.type === "NOT_CONFIGURED") return fail(e.message, 503);
      // Errores de validación de PEY (4xx) se devuelven tal cual; el resto es 502.
      return fail(e.message, e.status >= 400 && e.status < 500 ? 400 : 502);
    }
    const message = e instanceof Error ? e.message : "Error generando QR";
    return fail(message, 502);
  }
}

function serializeQr(qr: {
  id: string;
  codiQrId: string | null;
  qrString: string | null;
  amount: unknown;
  concept: string | null;
  isPermanent: boolean;
  status: string;
  createdAt: Date;
}) {
  return {
    id: qr.id,
    codiQrId: qr.codiQrId,
    qrString: qr.qrString,
    amount: qr.amount?.toString() ?? null,
    concept: qr.concept,
    isPermanent: qr.isPermanent,
    status: qr.status,
    createdAt: qr.createdAt,
  };
}
