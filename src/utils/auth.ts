import { NextAuthOptions, User } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { primaryRole } from "@/lib/authz";
import {
  checkLoginAttempts,
  recordFailedAttempt,
  recordSuccessfulAttempt,
  getBlockTimeRemaining,
} from "@/lib/rate-limit";

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 días
  },
  cookies: {
    sessionToken: {
      name: `${process.env.NODE_ENV === "production" ? "__Secure-" : ""}next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 30 * 24 * 60 * 60,
      },
    },
  },

  providers: [
    // Usuarios Puestito (compradores y staff) — Neon/PostgreSQL.
    CredentialsProvider({
      id: "puestito",
      name: "Puestito",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      authorize: async (credentials): Promise<User | null> => {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Email y contraseña son requeridos.");
        }

        const identifier = credentials.email.toLowerCase().trim();

        // Verificar límite de intentos
        const rateCheck = checkLoginAttempts(identifier);
        if (!rateCheck.allowed) {
          const remaining = Math.ceil(getBlockTimeRemaining(rateCheck.blockedUntil!) / 1000);
          throw new Error(`Demasiados intentos. Intenta de nuevo en ${remaining} segundos.`);
        }

        const user = await prisma.user.findUnique({
          where: { email: identifier },
          include: {
            roles: true,
            stallMemberships: { select: { stallId: true } },
            marketMemberships: { select: { marketId: true } },
          },
        });

        if (!user || !user.isActive) {
          recordFailedAttempt(identifier);
          throw new Error("Credenciales inválidas.");
        }

        const ok = await bcrypt.compare(
          credentials.password,
          user.passwordHash,
        );

        if (!ok) {
          recordFailedAttempt(identifier);
          throw new Error("Credenciales inválidas.");
        }

        // Login exitoso, limpiar intentos
        recordSuccessfulAttempt(identifier);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: "puestito",
          puestitoRoles: user.roles.map((r) => r.role).join(","),
          puestitoRole: primaryRole(user.roles.map((r) => r.role)) ?? undefined,
          puestitoStallIds: user.stallMemberships.map((m) => m.stallId),
          puestitoMarketIds: user.marketMemberships.map((m) => m.marketId),
        } as User;
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, account, trigger, session }) {
      // Modo ayudante: entrar no pide nada (solo baja permisos); salir exige la contraseña del dueño.
      if (trigger === "update" && token.provider === "puestito" && token.puestitoUserId) {
        const req = (session ?? {}) as { helper?: unknown; password?: unknown };
        if (req.helper === "enter") token.puestitoHelperMode = true;
        if (req.helper === "exit" && typeof req.password === "string" && token.puestitoHelperMode) {
          const key = `helper-exit:${token.puestitoUserId}`;
          if (checkLoginAttempts(key).allowed) {
            const owner = await prisma.user.findUnique({ where: { id: token.puestitoUserId }, select: { passwordHash: true, isActive: true } });
            if (owner?.isActive && (await bcrypt.compare(req.password, owner.passwordHash))) {
              recordSuccessfulAttempt(key);
              token.puestitoHelperMode = false;
            } else {
              recordFailedAttempt(key);
            }
          }
        }
        return token;
      }
      if (user) {
        token.id = user.id;
        token.role = user.role ?? "customer";
        if (account?.provider === "puestito") {
          token.provider = "puestito";
          token.puestitoUserId = user.id;
          token.puestitoRoles = user.puestitoRoles ?? "";
          // Rol principal y alcance: los usa el proxy para redirigir. La API siempre revalida en la base.
          token.puestitoRole = user.puestitoRole;
          token.puestitoStallIds = user.puestitoStallIds ?? [];
          token.puestitoMarketIds = user.puestitoMarketIds ?? [];
        }
      }
      return token;
    },

    async session({ session, token }) {
      session.user = {
        ...session.user,
        id: token.id || "",
        role: token.role,
      };
      if (token.provider === "puestito") {
        const stallIds = token.puestitoStallIds ?? [];
        const marketIds = token.puestitoMarketIds ?? [];
        session.puestito = {
          userId: (token.puestitoUserId as string) ?? "",
          roles: ((token.puestitoRoles as string) ?? "").split(",").filter(Boolean),
          role: token.puestitoRole ?? null,
          stallIds,
          marketIds,
          stallId: stallIds[0] ?? null,
          marketId: marketIds[0] ?? null,
          helperMode: token.puestitoHelperMode === true,
        };
      }

      return session;
    },
  },

  pages: {
    signIn: "/ingresar",
    error: "/ingresar",
  },

  secret: process.env.NEXTAUTH_SECRET,
};
