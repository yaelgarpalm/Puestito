import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { registerBankAccount } from "@/modules/payments/pey/bank-account";
import { PeyError } from "@/modules/payments/pey/client";
import { isValidClabe } from "@/lib/crypto";
import { verifyCsrf } from "@/lib/security";

export const dynamic = "force-dynamic";

const schema = z.object({
  merchantId: z.string(),
  alias: z.string().min(1).max(255),
  holderName: z.string().min(3).max(255),
  clabe: z.string().min(18).max(20),
  entity: z.enum(["PERSON", "BUSINESS"]),
  taxId: z.string().min(12).max(13).optional(),
});

/** POST /api/v1/bank-accounts — alta de cuenta bancaria CoDi del comerciante. */
export async function POST(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "merchant:write");
  if ("response" in auth) return auth.response;

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const { data, error } = await parseBody(req, schema);
  if (error) return error;

  const merchant = await prisma.merchant.findUnique({
    where: { id: data.merchantId },
    include: { stall: true },
  });
  if (!merchant || !canAccessStall(auth.principal, merchant.stallId)) return fail("Comerciante no encontrado", 404);

  try {
    const account = await registerBankAccount(data);
    return ok(
      {
        account: {
          id: account.id,
          peyAccountId: account.peyAccountId,
          codiStatus: account.codiStatus,
          clabeLast4: account.clabeLast4,
        },
      },
      { status: 201 },
    );
  } catch (e) {
    if (e instanceof PeyError) return fail(e.message, e.status);
    if (!isValidClabe(data.clabe.replace(/\s/g, ""))) {
      return fail("CLABE inválida", 400);
    }
    return fail(e instanceof Error ? e.message : "Error registrando cuenta", 502);
  }
}
