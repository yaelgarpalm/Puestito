"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { StallPanel, AuthField, authInputCls } from "@/components/puestito/auth/StallPanel";

const ADMIN_ROLES = ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"];

export default function PuestitoLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocus, setPasswordFocus] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await signIn("puestito", { email, password, redirect: false });
    if (res?.error) {
      setError("Correo o contraseña incorrectos. Revísalos e inténtalo de nuevo.");
      setShake((n) => n + 1);
      setLoading(false);
      return;
    }
    const session = await fetch("/api/auth/session").then((r) => r.json());
    const roles: string[] = session?.puestito?.roles ?? [];
    router.push(roles.some((r) => ADMIN_ROLES.includes(r)) ? "/admin" : "/puesto");
    router.refresh();
  }

  return (
    <div className="grid min-h-dvh bg-[#F3E9D7] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <StallPanel
        title="Abre tu puesto. Canelito te espera."
        lines={[
          "Cobra con CoDi, efectivo o tarjeta, también por peso.",
          "Inventario, caja y pedidos en línea en un solo lugar.",
          "Pídele a Canelito que registre entradas o arme un cobro.",
        ]}
        hide={passwordFocus && !showPassword}
      />

      <main className="flex items-start justify-center px-5 py-10 lg:items-center lg:py-16">
        <div className="w-full max-w-[400px]">
          <h1 className="entra font-display text-[clamp(2rem,4vw,2.75rem)] font-extrabold leading-none tracking-[-0.035em] text-[#302D24]">
            Entra a tu puesto
          </h1>
          <p className="entra mt-3 text-[#3D392F]" style={{ ["--d" as string]: "0.08s" }}>
            Vendedores y administradores de mercado.
          </p>

          <form
            key={shake}
            onSubmit={onSubmit}
            className={`mt-8 space-y-5 ${shake ? "sacude" : "entra"}`}
            style={{ ["--d" as string]: "0.16s" }}
          >
            <AuthField label="Correo electrónico">
              <input
                className={authInputCls}
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                placeholder="tu@correo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!error}
                required
              />
            </AuthField>

            <AuthField label="Contraseña">
              <span className="relative block">
                <input
                  className={`${authInputCls} pr-14`}
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setPasswordFocus(true)}
                  onBlur={() => setPasswordFocus(false)}
                  aria-invalid={!!error}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-[#3D392F] transition hover:bg-[#302D24]/5 hover:text-[#302D24] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B75D29]/20"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </AuthField>

            {error && (
              <p className="rounded-2xl bg-[#FBEAEA] px-4 py-3 text-base font-medium text-[#A33A2B]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B75D29] px-5 py-4 text-base font-bold text-white shadow-[0_14px_26px_-14px_rgb(183_93_41/0.9)] transition hover:bg-[#9A4A20] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B75D29]/35 active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "Abriendo tu puesto…" : "Entrar"}
              {!loading && <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" aria-hidden />}
            </button>
          </form>

          <div className="entra mt-8 border-t border-[#302D24]/10 pt-6" style={{ ["--d" as string]: "0.24s" }}>
            <p className="text-[15px] text-[#302D24]">
              ¿Todavía no tienes cuenta?{" "}
              <Link href="/puesto/registro" className="font-bold text-[#B75D29] underline-offset-4 hover:underline">
                Registra tu puesto
              </Link>
            </p>
            <p className="mt-3 text-base text-[#3D392F]">
              ¿Vienes a comprar?{" "}
              <Link href="/" className="font-semibold text-[#302D24] underline decoration-[#B75D29]/40 underline-offset-4 hover:text-[#B75D29]">
                Ir a la tienda
              </Link>
            </p>
            <p className="mt-6 flex items-center gap-2 text-base text-[#3D392F]">
              <ShieldCheck size={14} aria-hidden /> Pagos CoDi procesados por PEY · Conexión cifrada
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
