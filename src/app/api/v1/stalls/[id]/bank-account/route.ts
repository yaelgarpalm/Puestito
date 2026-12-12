import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePrincipalFromRequest } from "@/lib/api";
import { verifyCsrf } from "@/lib/security";
import { checkLoginAttempts, recordFailedAttempt } from "@/lib/rate-limit";
import { registerBankAccount } from "@/modules/payments/pey/bank-account";
import { PeyError } from "@/modules/payments/pey/client";
import { isValidClabe } from "@/lib/crypto";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({
  holderName: z.string().trim().min(3).max(255),
  clabe: z.string().trim().min(18).max(22),
  entity: z.enum(["PERSON", "BUSINESS"]),
  taxId: z.string().trim().min(12).max(13).optional(),
});

/** GET: ¿el puesto ya tiene CLABE? (solo últimos 4 y estado; nunca la CLABE). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  if (auth.principal.helperMode) return fail("En modo ayudante no se puede cambiar esto", 403);
  if (!auth.principal.stallIds.includes(id) && !auth.principal.isSuperAdmin) return fail("Puesto no encontrado", 404);

  const merchant = await prisma.merchant.findUnique({
    where: { stallId: id },
    select: { bankAccounts: { select: { clabeLast4: true, codiStatus: true, isDefault: true }, orderBy: { createdAt: "desc" } } },
  });
  const stall = await prisma.stall.findUnique({ where: { id }, select: { status: true } });
  return ok({ accounts: merchant?.bankAccounts ?? [], stallStatus: stall?.status ?? null });
}

/**
 * POST: el dueño del puesto da de alta su CLABE. Mismas validaciones que el alta por
 * administrador: dígito verificador, registro en PEY y cifrado; el puesto queda en
 * validación bancaria hasta que PEY la confirme.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  if (auth.principal.helperMode) return fail("En modo ayudante no se puede cambiar esto", 403);
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const member = await prisma.stallMember.findUnique({
    where: { stallId_userId: { stallId: id, userId: auth.principal.userId } },
    select: { role: true },
  });
  if (member?.role !== "MERCHANT") return fail("Solo el dueño del puesto puede registrar la CLABE", 403);

  const limiterKey = `clabe:${auth.principal.userId}`;
  if (!checkLoginAttempts(limiterKey).allowed) return fail("Demasiados intentos. Espera unos minutos.", 429);

  const { data, error } = await parseBody(req, schema);
  if (error) return error;
  const clabe = data.clabe.replace(/\s/g, "");
  if (!isValidClabe(clabe)) {
    recordFailedAttempt(limiterKey);
    return fail("La CLABE no es válida. Revisa los 18 números de tu estado de cuenta.", 400);
  }

  let merchant = await prisma.merchant.findUnique({ where: { stallId: id }, select: { id: true, userId: true } });
  if (!merchant) {
    const owns = await prisma.merchant.findUnique({ where: { userId: auth.principal.userId }, select: { id: true } });
    if (owns) return fail("Tu cuenta ya está ligada a otro puesto. Pide ayuda a tu administrador.", 409);
    merchant = await prisma.merchant.create({ data: { stallId: id, userId: auth.principal.userId }, select: { id: true, userId: true } });
  }
  if (merchant.userId !== auth.principal.userId) return fail("Solo el dueño del puesto puede registrar la CLABE", 403);

  try {
    const account = await registerBankAccount({
      merchantId: merchant.id,
      alias: `Puesto ${id.slice(-6)}`,
      holderName: data.holderName,
      clabe,
      entity: data.entity,
      taxId: data.taxId,
    });
    await audit({ actorId: auth.principal.userId, action: "bank_account.registered_by_owner", entityType: "Stall", entityId: id });
    return ok({ account: { clabeLast4: account.clabeLast4, codiStatus: account.codiStatus } }, { status: 201 });
  } catch (e) {
    recordFailedAttempt(limiterKey);
    if (e instanceof PeyError) return fail(e.message, e.status >= 400 && e.status < 500 ? 400 : 502);
    return fail("No pudimos registrar tu CLABE. Intenta más tarde.", 502);
  }
}
