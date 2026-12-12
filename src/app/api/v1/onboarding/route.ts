import { NextRequest } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody } from "@/lib/api";
import { checkLoginAttempts, recordFailedAttempt } from "@/lib/rate-limit";
import { requireSameOrigin } from "@/lib/security";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  stallName: z.string().trim().min(2).max(80),
  marketId: z.string().min(1).max(40),
  stallNumber: z.string().trim().min(1).max(12).regex(/^[\p{L}\p{N} -]+$/u),
  phone: z.string().trim().regex(/^\+?[0-9 ]{10,16}$/).optional(),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(100),
});

/**
 * POST /api/v1/onboarding — alta de vendedor con su puesto en un solo paso.
 * El puesto nace PENDING: no aparece al público y no cobra dinero real hasta que el
 * administrador del mercado lo aprueba y PEY valida la CLABE. Sí permite el cobro de práctica.
 */
export async function POST(req: NextRequest) {
  const originError = requireSameOrigin(req);
  if (originError) return originError;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  if (!checkLoginAttempts(`register:${ip}`).allowed) {
    return fail("Demasiados intentos de registro. Intenta más tarde.", 429);
  }

  const { data, error } = await parseBody(req, schema);
  if (error) return error;

  const market = await prisma.market.findFirst({ where: { id: data.marketId, status: "ACTIVE" }, select: { id: true, organizationId: true } });
  if (!market) return fail("Ese mercado no está disponible", 404);

  const email = data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    recordFailedAttempt(`register:${ip}`);
    return fail("Ya existe una cuenta con ese correo. Inicia sesión.", 409);
  }

  const passwordHash = await bcrypt.hash(data.password, 10);
  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: data.name, email, passwordHash, phone: data.phone?.replace(/\s/g, "") },
        select: { id: true },
      });
      const stall = await tx.stall.create({
        data: { marketId: market.id, number: data.stallNumber.toUpperCase(), name: data.stallName, status: "PENDING" },
        select: { id: true },
      });
      await tx.userRole.create({ data: { userId: user.id, role: "MERCHANT" } });
      await tx.stallMember.create({ data: { stallId: stall.id, userId: user.id, role: "MERCHANT" } });
      await tx.merchant.create({ data: { stallId: stall.id, userId: user.id, phone: data.phone?.replace(/\s/g, "") } });
      return { userId: user.id, stallId: stall.id };
    });
    await audit({ actorId: created.userId, marketId: market.id, organizationId: market.organizationId, action: "onboarding.stall_created", entityType: "Stall", entityId: created.stallId });
    return ok({ stallId: created.stallId }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("Ya hay un puesto con ese número en este mercado. Revisa el número.", 409);
    }
    throw e;
  }
}
