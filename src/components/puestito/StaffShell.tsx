"use client";

import { BrandLogo } from "@/components/puestito/BrandLogo";
import { ReactNode, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import clsx from "clsx";
import {
  LayoutDashboard, Store, ShoppingCart, Package, Boxes,
  Wallet, QrCode, BarChart3, Settings, LogOut, Menu, X, ClipboardList, UserRound,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { ChatWidget } from "@/components/puestito/chat/ChatWidget";
import PaymentConfirmation from "@/components/puestito/payment-confirmation";
import OfflineStatus from "@/components/puestito/offline-status";
import PinLock from "@/components/puestito/pin-lock";
import { RoleBadge } from "@/components/ui/role-badge";

/** Vista de cobro sin distracciones: sin menús ni asistente. */
export const QUICK_CHARGE_PATH = "/puesto/cobrar-rapido";

interface NavItem { href: string; label: string; icon: ReactNode }

const MERCHANT_NAV: NavItem[] = [
  { href: "/puesto", label: "Inicio", icon: <LayoutDashboard size={20} strokeWidth={1.8} /> },
  { href: "/puesto/cobrar", label: "Cobrar", icon: <ShoppingCart size={20} strokeWidth={1.8} /> },
  { href: "/puesto/ventas", label: "Ventas", icon: <ReceiptIcon /> },
  { href: "/puesto/pedidos", label: "Pedidos", icon: <ClipboardList size={20} strokeWidth={1.8} /> },
  { href: "/puesto/clientes", label: "Clientes", icon: <UserRound size={20} strokeWidth={1.8} /> },
  { href: "/puesto/productos", label: "Productos", icon: <Package size={20} strokeWidth={1.8} /> },
  { href: "/puesto/inventario", label: "Inventario", icon: <Boxes size={20} strokeWidth={1.8} /> },
  { href: "/puesto/caja", label: "Caja", icon: <Wallet size={20} strokeWidth={1.8} /> },
  { href: "/puesto/qr", label: "QR CoDi", icon: <QrCode size={20} strokeWidth={1.8} /> },
  { href: "/puesto/ajustes", label: "Ajustes", icon: <Settings size={20} strokeWidth={1.8} /> },
];

/** Lo único que ve un teléfono en modo ayudante (el servidor también lo hace cumplir). */
const HELPER_NAV = new Set(["/puesto/cobrar", "/puesto/pedidos"]);

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Panel", icon: <LayoutDashboard size={20} strokeWidth={1.8} /> },
  { href: "/admin/mercados", label: "Mercados", icon: <Store size={20} strokeWidth={1.8} /> },
  { href: "/admin/analytics", label: "Analítica", icon: <BarChart3 size={20} strokeWidth={1.8} /> },
  { href: "/admin/reportes", label: "Reportes", icon: <ReceiptIcon /> },
];

function ReceiptIcon() {
  return <ClipboardList size={20} strokeWidth={1.8} />;
}

function Logo({ size = "md" }: { size?: "md" | "sm" }) {
  return (
    <BrandLogo size={size === "md" ? 40 : 34} />
  );
}

// Bottom nav móvil: acción principal COBRAR elevada al centro.
const MOBILE_TABS: { href: string; label: string; icon: ReactNode }[] = [
  { href: "/puesto", label: "Inicio", icon: <LayoutDashboard size={22} strokeWidth={1.8} /> },
  { href: "/puesto/ventas", label: "Ventas", icon: <ReceiptIcon /> },
  { href: "/__cobrar__", label: "Cobrar", icon: <ShoppingCart size={24} strokeWidth={2} /> },
  { href: "/puesto/pedidos", label: "Pedidos", icon: <ClipboardList size={22} strokeWidth={1.8} /> },
  { href: "/puesto/caja", label: "Caja", icon: <Wallet size={22} strokeWidth={1.8} /> },
];

export function StaffShell({
  mode,
  children,
}: {
  mode: "merchant" | "admin";
  children: ReactNode;
}) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isStaff = !!session?.puestito?.userId;
  const isLoginPage = (pathname?.includes("/login") || pathname?.includes("/registro")) ?? false;

  useEffect(() => {
    if (status === "loading" || isLoginPage) return;
    if (!isStaff) {
      router.replace("/puesto/login");
    }
  }, [status, isStaff, router, isLoginPage]);

  // Ctrl+Shift+C abre "Solo cobrar" desde cualquier vista del panel del vendedor.
  useEffect(() => {
    if (mode !== "merchant") return;
    router.prefetch(QUICK_CHARGE_PATH);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        router.push(QUICK_CHARGE_PATH);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, router]);

  if (isLoginPage) return <>{children}</>;

  // Durante un update() de la sesión (modo ayudante) status vuelve a "loading": no desmontar la pantalla.
  if ((status === "loading" && !session) || !isStaff) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F0E4]">
        <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#B75D29]/20 border-t-[#B75D29]" />
      </div>
    );
  }

  // Pantallas a pantalla completa, sin menú: cobro rápido y primer cobro de práctica.
  if (mode === "merchant" && (pathname === QUICK_CHARGE_PATH || pathname === "/puesto/primer-cobro")) {
    return (
      <>
        {children}
        <PaymentConfirmation />
        <PinLock />
      </>
    );
  }

  const helperMode = session?.puestito?.helperMode === true;
  const nav = mode === "merchant" ? (helperMode ? MERCHANT_NAV.filter((i) => HELPER_NAV.has(i.href)) : MERCHANT_NAV) : ADMIN_NAV;
  const mobileTabs = helperMode ? MOBILE_TABS.filter((t) => t.href === "/__cobrar__" || HELPER_NAV.has(t.href)) : MOBILE_TABS;
  const home = mode === "merchant" ? "/puesto" : "/admin";
  const userName = session?.user?.name ?? session?.user?.email ?? "Cuenta";

  const renderNav = () => (
    <nav className="flex flex-col gap-0.5" aria-label="Navegación principal">
      {nav.map((item) => {
        const active =
          item.href === home ? pathname === home : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "puestito-touch puestito-focus flex items-center gap-3 rounded-xl px-3 py-3 text-base font-semibold transition-[background-color,color] duration-150",
              active
                ? "bg-[#F3E9D7] text-[#302D24]"
                : "text-[#6E675A] hover:bg-[#F7F0E4] hover:text-[#302D24]",
            )}
          >
            <span className={clsx("shrink-0", active ? "text-[#B75D29]" : "text-[#6E675A]")}>
              {item.icon}
            </span>
            {item.label}
          </Link>
        );
      })}
      <div className="my-2 border-t border-[#E4D8C3]" />
      <button
        onClick={() => signOut({ callbackUrl: "/puesto/login" })}
        className="puestito-touch puestito-focus flex items-center gap-3 rounded-xl px-3 py-3 text-base font-semibold text-[#D94B4B] hover:bg-[#FBEAEA] transition-[background-color] duration-150"
      >
        <LogOut size={20} strokeWidth={1.8} />
        Cerrar sesión
      </button>
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F7F0E4] text-[#302D24] font-outfit">
      {/* Sidebar desktop */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-[#E4D8C3] bg-white z-40">
        <Link href={home} className="flex items-center gap-2.5 px-5 h-16 border-b border-[#EFE3C9]">
          <Logo />
          <span className="font-bold text-[17px] tracking-tight text-[#302D24]">
            Puestito
          </span>
        </Link>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          {renderNav()}
        </div>
        <div className="border-t border-[#EFE3C9] px-5 py-4">
          <p className="text-sm font-semibold text-[#302D24] truncate">{userName}</p>
          {session?.puestito?.role ? (
            <RoleBadge role={session.puestito.role} className="mt-0.5" />
          ) : (
            <p className="text-base text-[#3D392F] capitalize">{mode === "admin" ? "Administrador" : "Comerciante"}</p>
          )}
        </div>
      </aside>

      {/* Topbar mobile */}
      <header className="md:hidden sticky top-0 z-40 flex items-center justify-between border-b border-[#E4D8C3] bg-white/90 backdrop-blur-md px-4 h-14">
        <Link href={home} className="flex items-center gap-2 font-bold tracking-tight">
          <Logo size="sm" />
          Puestito
        </Link>
        <button
          onClick={() => setOpen(true)}
          aria-label="Abrir menú"
          className="puestito-touch puestito-focus grid h-12 w-12 place-items-center rounded-xl text-[#302D24] hover:bg-[#F7F0E4]"
        >
          <Menu size={22} />
        </button>
      </header>

      {/* Drawer mobile */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-[#302D24]/40 backdrop-blur-[2px] animate-[fadeIn_.2s_ease-out]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-white p-4 shadow-2xl overscroll-contain animate-[slideInLeft_.25s_cubic-bezier(0.16,1,0.3,1)]" role="dialog" aria-modal="true" aria-label="Menú">
            <div className="flex items-center justify-between mb-4 px-1">
              <span className="flex items-center gap-2 font-bold tracking-tight">
                <Logo size="sm" /> Puestito
              </span>
              <button
                onClick={() => setOpen(false)}
                aria-label="Cerrar menú"
                className="puestito-touch puestito-focus grid h-9 w-9 place-items-center rounded-xl hover:bg-[#F7F0E4]"
              >
                <X size={20} />
              </button>
            </div>
            {renderNav()}
          </div>
        </div>
      )}

      <main className={clsx("px-4 py-6 md:ml-60 md:px-8", mode === "merchant" && "pb-28")}>
        {mode === "merchant" && helperMode && (
          <Link href="/puesto/ayudante" className="puestito-focus mb-3 flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-[#302D24] px-4 text-base font-bold text-white">
            Modo ayudante: puedes cobrar, no ver totales
            <span className="underline">Salir</span>
          </Link>
        )}
        {mode === "merchant" && <OfflineStatus />}
        {children}
      </main>

      <ChatWidget context={mode === "admin" ? "admin" : "seller"} />
      {mode === "merchant" && <PaymentConfirmation />}
      {mode === "merchant" && <PinLock />}

      {/* Bottom nav merchant (mobile) — COBRAR elevado al centro */}
      {mode === "merchant" && (
        <nav
          className={clsx("md:hidden fixed bottom-0 inset-x-0 z-40 grid border-t border-[#E4D8C3] bg-white/95 backdrop-blur-md", helperMode ? "grid-cols-2" : "grid-cols-5")}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          aria-label="Navegación rápida"
        >
          {mobileTabs.map((item) => {
            if (item.href === "/__cobrar__") {
              const active = pathname === QUICK_CHARGE_PATH;
              return (
                <div key={item.href} className="flex justify-center -mt-8">
                  <Link
                    href={QUICK_CHARGE_PATH}
                    aria-label="Cobrar"
                    className={clsx(
                      "puestito-touch puestito-focus flex h-[4.5rem] w-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-2xl text-base font-extrabold text-white shadow-[0_8px_20px_rgba(23,34,28,0.28)] transition-[transform,background-color] duration-150 active:scale-95 motion-reduce:active:scale-100",
                      active ? "bg-[#302D24]" : "bg-[#B75D29]",
                    )}
                  >
                    {item.icon}
                    Cobrar
                  </Link>
                </div>
              );
            }
            const active = pathname === item.href || (item.href !== "/puesto" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "puestito-touch puestito-focus flex min-h-16 flex-col items-center justify-center gap-0.5 pt-2 pb-2 text-base font-bold leading-tight transition-colors duration-150",
                  active ? "text-[#B75D29]" : "text-[#302D24]",
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
