"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { QRCode } from "react-qr-code";
import { Card, Btn, PageHeader, fmtMXN, inputCls, EmptyState } from "@/components/puestito/ui";
import { speak, phrases } from "@/modules/voice/client";
import { notifyPaymentConfirmed } from "@/lib/payment-alert";
import DigitalReceipt from "@/components/puestito/digital-receipt";
import { Zap, ReceiptText, CheckCircle2, Banknote, QrCode, Layers, Clock3, CreditCard, Star, TrendingUp } from "lucide-react";
import { apiFetch } from "@/lib/fetch";
import { cachedGet, isOffline, saveOfflineCashSale } from "@/lib/offline-sales-client";
import { track } from "@/lib/analytics";
import { formatQty, isWeighed, lineTotal, unitShort } from "@/lib/units";
import WeightDialog from "@/components/puestito/pos/WeightDialog";
import { POS_PREFILL_KEY, takePosPrefill } from "@/lib/chat-actions-client";

interface Product {
  id: string; name: string; price: string; unit: string;
  imageUrl: string | null; isFavorite: boolean;
  inventory: { quantity: string } | null;
}
interface CartItem { product: Product; qty: number }
interface Customer { id: string; name: string; phone: string | null }

interface SaleResult { saleId: string; number: string; status: string; total: string }
interface QrInfo { id: string; qrString: string | null; amount: string | null; status: string }
interface Receipt {
  number: string; total: string; method: string;
  items: { name: string; qty: number; price: number; unit?: string }[];
  stallLabel: string;
}
interface StripeSaleStatus {
  paymentStatus: string;
  sale: {
    id: string;
    number: string;
    status: string;
    total: string;
    stallId: string;
    stallLabel: string;
    items: { name: string; quantity: number; unitPrice: number }[];
  };
}

const QUICK_AMOUNTS = [10, 20, 50, 100, 200];
/** Favoritos del vendedor por puesto, guardados en este dispositivo. */
const favKey = (stallId: string) => `puestito-pos-favs:${stallId}`;
function readFavs(stallId: string): string[] {
  try {
    const raw = localStorage.getItem(favKey(stallId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function CobrarPage() {
  const [stallId, setStallId] = useState("");
  const [stalls, setStalls] = useState<{ id: string; number: string; name: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState<"CASH" | "CODI" | "MIXED" | "CARD">("CASH");
  const [cashAmount, setCashAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SaleResult | null>(null);
  const [qr, setQr] = useState<QrInfo | null>(null);
  const [error, setError] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [quickAmount, setQuickAmount] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [stripeSaleId, setStripeSaleId] = useState<string | null>(null);
  const [stripePaymentStatus, setStripePaymentStatus] = useState("");
  const [stripePending, setStripePending] = useState(false);
  const [stripeCancelNotice, setStripeCancelNotice] = useState(false);
  // Producto por peso que se está capturando en la báscula.
  const [weighing, setWeighing] = useState<Product | null>(null);
  const [favs, setFavs] = useState<string[]>([]);
  const [topIds, setTopIds] = useState<string[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Con respaldo local: sin señal se trabaja con la última lista de puestos guardada.
    void cachedGet<{ id: string; number: string; name: string }[]>("/api/v1/dashboard", "stalls", (j) => (j.data as { stalls: { id: string; number: string; name: string }[] }).stalls).then(({ value }) => {
      if (!value) return;
      setStalls(value);
      if (value.length === 1) setStallId(value[0].id);
    });
  }, []);

  useEffect(() => {
    if (!stallId) return;
    void cachedGet<Product[]>(`/api/v1/products?stallId=${stallId}`, `products:${stallId}`, (j) => (j.data as { products: Product[] }).products).then(({ value }) => {
      if (value) setProducts(value);
    });
    apiFetch(`/api/v1/customers?stallId=${stallId}`)
      .then((r) => r.json())
      .then((j) => j.ok && setCustomers(j.data.customers))
      .catch(() => {});
    apiFetch(`/api/v1/products/top?stallId=${stallId}&days=7&limit=5`)
      .then((r) => r.json())
      .then((j) => j.ok && setTopIds((j.data.top as { productId: string }[]).map((t) => t.productId)))
      .catch(() => setTopIds([]));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación desde localStorage al cambiar de puesto
    setFavs(readFavs(stallId));
  }, [stallId]);

  function toggleFav(productId: string) {
    setFavs((cur) => {
      const next = cur.includes(productId) ? cur.filter((id) => id !== productId) : [...cur, productId];
      localStorage.setItem(favKey(stallId), JSON.stringify(next));
      return next;
    });
  }

  // Favoritos primero, luego los más vendidos de la semana (máx. 8 botones).
  const shortcuts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const ids = [...favs, ...topIds.filter((id) => !favs.includes(id))];
    return ids
      .map((id) => byId.get(id))
      .filter((p): p is Product => !!p)
      .slice(0, 8);
  }, [products, favs, topIds]);

  // Ticket armado por Canelito ("cóbrame 2 kg de jitomate…"): se carga al
  // llegar los productos del puesto. El cobro lo sigue haciendo el vendedor.
  useEffect(() => {
    if (!products.length) return;
    const apply = () => {
      const items = takePosPrefill();
      if (!items.length) return;
      const lines = items
        .map((i) => ({ product: products.find((p) => p.id === i.productId), qty: Number(i.quantity) }))
        .filter((l): l is CartItem => !!l.product && l.qty > 0);
      if (!lines.length) {
        // Productos de otro puesto: se deja para cuando se elija ese puesto.
        sessionStorage.setItem(POS_PREFILL_KEY, JSON.stringify(items));
        return;
      }
      setCart(lines);
      setResult(null);
      setQr(null);
    };
    apply();
    window.addEventListener("puestito:pos-prefill", apply);
    return () => window.removeEventListener("puestito:pos-prefill", apply);
  }, [products]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("stripe_session");
    const cancelledSaleId = params.get("stripe_cancel") ? params.get("saleId") : null;
    if (!sessionId && !cancelledSaleId) return;

    let active = true;
    const lookup = new URLSearchParams(
      sessionId ? { sessionId } : { saleId: cancelledSaleId ?? "" },
    ).toString();

    const checkStatus = async () => {
      try {
        const response = await apiFetch(`/api/v1/stripe/status?${lookup}`);
        const json = await response.json();
        if (!active) return;
        if (!json.ok) {
          setError(json.error ?? "No se pudo consultar el pago de Stripe");
          setStripePending(false);
          if (pollRef.current) clearInterval(pollRef.current);
          return;
        }

        const status = json.data as StripeSaleStatus;
        const sale = status.sale;
        setMethod("CARD");
        setStripeCancelNotice(Boolean(cancelledSaleId));
        setResult({
          saleId: sale.id,
          number: sale.number,
          status: sale.status,
          total: sale.total,
        });
        setStripeSaleId(sale.id);
        setStripePaymentStatus(status.paymentStatus);
        setStallId(sale.stallId);

        if (status.paymentStatus === "CONFIRMED") {
          setStripePending(false);
          setTicketOpen(true);
          setReceipt({
            number: sale.number,
            total: sale.total,
            method: "CARD",
            stallLabel: sale.stallLabel,
            items: sale.items.map((item) => ({
              name: item.name,
              qty: item.quantity,
              price: item.unitPrice,
            })),
          });
          if (pollRef.current) clearInterval(pollRef.current);
          notifyPaymentConfirmed({ amount: Number(sale.total), saleId: sale.id, saleNumber: sale.number, method: "CARD" });
          window.history.replaceState({}, "", window.location.pathname);
        } else if (status.paymentStatus === "FAILED" || status.paymentStatus === "EXPIRED") {
          setStripePending(false);
          setError("Stripe no completó el pago. Puedes intentarlo de nuevo.");
          if (pollRef.current) clearInterval(pollRef.current);
          window.history.replaceState({}, "", window.location.pathname);
        } else {
          setStripePending(Boolean(sessionId));
        }
      } catch {
        if (active) setError("No se pudo consultar el pago; volveremos a intentarlo.");
      }
    };

    void checkStatus();
    if (sessionId) {
      pollRef.current = setInterval(() => void checkStatus(), 3000);
    }

    return () => {
      active = false;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
    return [...list].sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite));
  }, [products, search]);

  const total = Math.round(cart.reduce((acc, i) => acc + lineTotal(Number(i.product.price), i.qty), 0) * 100) / 100;
  const effectiveTotal = quickAmount ?? total;
  const stallLabel = stalls.find((s) => s.id === stallId)
    ? `Puesto ${stalls.find((s) => s.id === stallId)!.number}`
    : "";

  function addToCart(p: Product) {
    setQuickAmount(null); setCustomAmount("");
    // Por kilo / litro: se captura el peso antes de agregarlo.
    if (isWeighed(p.unit)) { setWeighing(p); return; }
    setCart((c) => {
      const found = c.find((i) => i.product.id === p.id);
      if (found) return c.map((i) => i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i);
      return [...c, { product: p, qty: 1 }];
    });
  }
  function setWeight(p: Product, qty: number) {
    setCart((c) => c.some((i) => i.product.id === p.id)
      ? c.map((i) => i.product.id === p.id ? { ...i, qty } : i)
      : [...c, { product: p, qty }]);
    setWeighing(null);
  }
  function setQty(productId: string, qty: number) {
    setCart((c) => qty <= 0 ? c.filter((i) => i.product.id !== productId) : c.map((i) => i.product.id === productId ? { ...i, qty } : i));
  }

  function reset() {
    setCart([]); setResult(null); setQr(null); setCashAmount(""); setMethod("CASH"); setError("");
    setQuickAmount(null); setCustomAmount(""); setReceipt(null); setTicketOpen(false); setCustomerId("");
    setStripeSaleId(null); setStripePaymentStatus(""); setStripePending(false); setStripeCancelNotice(false);
    if (pollRef.current) clearInterval(pollRef.current);
  }

  async function beginStripeCheckout(saleId: string) {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/v1/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ saleId }),
      });
      const json = await response.json();
      if (!json.ok || typeof json.data?.url !== "string") {
        setError(json.error ?? "No se pudo iniciar Stripe Checkout");
        return;
      }
      window.location.assign(json.data.url);
    } catch {
      setError("No se pudo iniciar Stripe Checkout. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  function buildReceipt(sale: SaleResult, quick: number | null = quickAmount): Receipt {
    return {
      number: sale.number,
      total: sale.total,
      method,
      stallLabel,
      items: quick != null
        ? [{ name: "Venta rápida", qty: 1, price: quick }]
        : cart.map((i) => ({ name: i.product.name, qty: i.qty, price: Number(i.product.price), unit: i.product.unit })),
    };
  }

  async function charge(directQuick?: number) {
    const quick = directQuick ?? quickAmount;
    const isQuick = quick != null;
    const amountDue = quick ?? total;
    if ((!cart.length && !isQuick) || !stallId) return;
    setBusy(true); setError("");
    track("charge_started", { method, source: isQuick ? "quick" : "pos" });
    const items = isQuick
      ? [{ name: "Venta rápida", quantity: 1, unitPrice: quick }]
      : cart.map((i) => ({
          productId: i.product.id, name: i.product.name,
          quantity: i.qty, unitPrice: Number(i.product.price),
        }));
    const idempotencyKey = crypto.randomUUID();
    // Efectivo sin señal: se guarda en el teléfono con su clave y se sube solo, sin duplicarse.
    const saveOffline = () => {
      saveOfflineCashSale(stallId, items, idempotencyKey);
      setBusy(false);
      track("charge_completed", { method: "CASH", offline: true });
      setResult({ saleId: "", number: "Guardada sin señal", status: "PAID", total: String(amountDue) });
      setReceipt(buildReceipt({ saleId: "", number: "Sin señal", status: "PAID", total: String(amountDue) }, quick));
      speak(phrases.saleCompleted(String(amountDue)));
    };
    if (method === "CASH" && isOffline()) return saveOffline();
    let res: Response;
    try {
      res = await apiFetch("/api/v1/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stallId,
          items,
          paymentMethod: method,
          cashAmount: method === "MIXED" ? Number(cashAmount || 0) : undefined,
          customerId: customerId || undefined,
          idempotencyKey,
          clientTotal: amountDue,
        }),
      });
    } catch {
      if (method === "CASH") return saveOffline();
      setBusy(false);
      setError("No hay señal. Cobra en efectivo: la venta se guarda y se sube sola.");
      return;
    }
    if (method === "CASH" && res.status >= 500) return saveOffline();
    const json = await res.json();
    setBusy(false);
    if (!json.ok) { setError(json.error ?? "Error al registrar venta"); return; }

    const sale: SaleResult = json.data;
    setResult(sale);

    if (method === "CARD") {
      setStripeSaleId(sale.saleId);
      setStripePaymentStatus("PENDING");
      await beginStripeCheckout(sale.saleId);
      return;
    }

    if (method === "CASH" || (method === "MIXED" && Number(cashAmount || 0) >= amountDue)) {
      track("charge_completed", { method, offline: false });
      setReceipt(buildReceipt(sale, quick)); setTicketOpen(true);
      speak(phrases.saleCompleted(sale.total));
      return;
    }

    // CoDi: generar QR dinámico ligado a la venta y esperar webhook
    const qrRes = await apiFetch("/api/v1/codi/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stallId, saleId: sale.saleId,
        amount: method === "MIXED" ? amountDue - Number(cashAmount || 0) : amountDue,
      }),
    });
    const qrJson = await qrRes.json();
    if (qrJson.ok) setQr(qrJson.data.qr);

    pollRef.current = setInterval(async () => {
      const s = await apiFetch(`/api/v1/codi/status?saleId=${sale.saleId}`).then((r) => r.json());
      if (s.ok && s.data.isPaid) {
        if (pollRef.current) clearInterval(pollRef.current);
        setReceipt(buildReceipt(sale, quick)); setTicketOpen(true);
        track("charge_completed", { method: "CODI" });
        notifyPaymentConfirmed({ amount: Number(sale.total), saleId: sale.saleId, saleNumber: sale.number, method: "CODI" });
      }
    }, 3000);
  }

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  if (!stallId && stalls.length === 0) {
    return <EmptyState title="No tienes puestos asignados" hint="Contacta a tu administrador de mercado." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Cobrar" subtitle="Registra una venta en tu puesto" />

      {stalls.length > 1 && (
        <select className={inputCls} value={stallId} onChange={(e) => { setStallId(e.target.value); setCart([]); reset(); }}>
          {stalls.map((s) => <option key={s.id} value={s.id}>Puesto {s.number} — {s.name}</option>)}
        </select>
      )}

      {result ? (
        <Card className="overflow-hidden">
          {method === "CARD" && result.status !== "PAID" ? (
            <div className="p-6 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FDF3DC] grid place-items-center">
                {stripePending ? <Clock3 size={26} className="text-[#D99D48]" /> : <CreditCard size={26} className="text-[#B75D29]" />}
              </div>
              <div>
                <p className="text-base font-semibold text-[#3D392F]">
                  {stripePending ? "Esperando confirmación de Stripe" : stripeCancelNotice ? "Pago cancelado" : "Venta pendiente de pago"}
                </p>
                <p className="font-bold text-2xl text-[#302D24] tnum mt-1">{fmtMXN(result.total)}</p>
              </div>
              <p className="text-base text-[#3D392F]">
                La venta {result.number} solo se marcará pagada al recibir confirmación verificada de Stripe.
              </p>
              {error && <p className="text-base text-[#D94B4B]" role="alert">{error}</p>}
              {(stripeCancelNotice || stripePaymentStatus === "FAILED" || stripePaymentStatus === "EXPIRED" || !stripePending) && (
                <Btn className="w-full" onClick={() => stripeSaleId && beginStripeCheckout(stripeSaleId)} disabled={busy || !stripeSaleId}>
                  {busy ? "Conectando…" : "Volver al pago"}
                </Btn>
              )}
            </div>
          ) : qr && !qr.status?.includes("PAID") ? (
            <div className="p-6 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FDF3DC] grid place-items-center">
                <Clock3 size={26} className="text-[#D99D48]" />
              </div>
              <div>
                <p className="text-base font-semibold text-[#3D392F]">Esperando pago</p>
                <p className="font-bold text-2xl text-[#302D24] tnum mt-1">{fmtMXN(qr.amount)}</p>
              </div>
              {qr.qrString ? (
                <div className="mx-auto w-56 h-56 bg-white p-3 rounded-2xl border border-[#E4D8C3] shadow-sm">
                  <QRCode value={qr.qrString} size={200} />
                </div>
              ) : (
                <div className="mx-auto w-56 h-56 grid place-items-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#B75D29] border-t-transparent" />
                </div>
              )}
              <p className="text-base text-[#3D392F]">
                El cliente escanea con su app bancaria · Venta {result.number}
              </p>
              <p className="text-base text-[#6E675A]/70">Te avisaremos cuando se confirme el pago.</p>
            </div>
          ) : (
            <div className="relative bg-[#302D24] text-white p-6 sm:p-8 text-center">
              <div className="relative">
                <div className="mx-auto w-16 h-16 rounded-full bg-white/15 grid place-items-center backdrop-blur animate-[popIn_.35s_cubic-bezier(0.16,1,0.3,1)]">
                  <CheckCircle2 size={34} className="text-[#D99D48]" />
                </div>
                <p className="mt-4 text-base font-semibold text-white/90">
                  {result.status === "PAID" ? "Pago recibido" : "Venta registrada"}
                </p>
                <p className="text-5xl font-bold tracking-tight tnum mt-2">{fmtMXN(result.total)}</p>
                <p className="text-base text-white/90 mt-1">{result.number} · {stallLabel}</p>
              </div>
            </div>
          )}

          <div className="p-5 space-y-4">
          {receipt && result && !result.saleId && (
            <p role="status" className="rounded-2xl bg-[#302D24] p-4 text-base font-semibold text-white">
              Sin señal: la venta quedó guardada en tu teléfono y se sube sola cuando vuelva la red. El ticket se podrá mandar después desde Ventas.
            </p>
          )}
          {receipt && result?.saleId && (
            <Btn variant="accent" className="w-full" onClick={() => setTicketOpen(true)}>
              <ReceiptText size={16} aria-hidden /> Ver ticket para compartir
            </Btn>
          )}

          <Btn variant="ghost" onClick={reset} className="w-full">Nueva venta</Btn>
          </div>
        </Card>
      ) : (
        <div className="grid md:grid-cols-5 gap-4">
          {/* Catálogo */}
          <div className="md:col-span-3 space-y-3">
            {/* Venta rápida: importes frecuentes / libre */}
            <Card className="p-3">
              <p className="text-base font-semibold text-[#3D392F] mb-2 flex items-center gap-1">
                <Zap size={13} className="text-[#D99D48]" /> Venta rápida
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_AMOUNTS.map((a) => (
                  <button
                    key={a}
                    aria-label={method === "CODI" ? `Cobrar ${a} pesos con CoDi ahora` : `Monto rápido de ${a} pesos`}
                    onClick={() => {
                      setCart([]);
                      if (method === "CODI") { setQuickAmount(a); void charge(a); return; }
                      setQuickAmount(quickAmount === a ? null : a);
                    }}
                    disabled={busy}
                    className={`rounded-full px-4 py-1.5 text-base font-bold border transition ${
                      quickAmount === a
                        ? "bg-[#D99D48] border-[#D99D48] text-[#302D24]"
                        : "border-[#E4D8C3] bg-white hover:border-[#D99D48]"
                    }`}
                  >
                    ${a}
                  </button>
                ))}
                <div className="flex items-center gap-1">
                  <span className="text-base text-[#3D392F]">$</span>
                  <input
                    className="w-20 rounded-full border border-[#E4D8C3] px-3 py-1.5 text-base text-center focus:outline-none focus:ring-2 focus:ring-[#B75D29]/40"
                    type="number" min="1" step="0.01" placeholder="Otro"
                    value={customAmount}
                    onChange={(e) => {
                      setCustomAmount(e.target.value);
                      const v = Number(e.target.value);
                      setQuickAmount(e.target.value && v > 0 ? v : null);
                      if (e.target.value) setCart([]);
                    }}
                  />
                </div>
              </div>
              {quickAmount != null ? (
                <p className="text-base text-[#B75D29] font-semibold mt-2">
                  Cobro rápido por {fmtMXN(quickAmount)} — toca &quot;Cobrar&quot; abajo.
                </p>
              ) : method === "CODI" ? (
                <p className="text-base text-[#3D392F] mt-2">Con CoDi, tocar un monto genera el QR al instante.</p>
              ) : null}
            </Card>

            {shortcuts.length > 0 && quickAmount == null && (
              <section aria-labelledby="pos-atajos">
                <h2 id="pos-atajos" className="mb-2 flex items-center gap-1.5 text-base font-semibold text-[#3D392F]">
                  <TrendingUp size={13} className="text-[#B75D29]" aria-hidden /> Más vendidos y favoritos
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {shortcuts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addToCart(p)}
                      aria-label={`Agregar ${p.name}, ${fmtMXN(p.price)}${isWeighed(p.unit) ? ` por ${unitShort(p.unit)}` : ""}`}
                      className="puestito-touch flex min-h-[72px] items-center gap-2.5 rounded-2xl border-2 border-[#B75D29]/25 bg-[#FBF6EC] p-2.5 text-left transition-[border-color,transform] duration-150 hover:border-[#B75D29] active:scale-[0.97]"
                    >
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- miniatura de catálogo, tamaño fijo
                        <img src={p.imageUrl} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#B75D29]/15 text-base font-bold text-[#B75D29]">
                          {p.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-base font-bold text-[#302D24]">{p.name}</span>
                        <span className="block text-base font-semibold text-[#B75D29] tnum">
                          {fmtMXN(p.price)}{isWeighed(p.unit) && <span className="text-base text-[#3D392F]">/{unitShort(p.unit)}</span>}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <input className={inputCls} placeholder="Buscar producto…" value={search} onChange={(e) => { setSearch(e.target.value); if (e.target.value) setQuickAmount(null); }} disabled={quickAmount != null} />
            {filtered.length === 0 ? (
              <EmptyState title="Sin productos" hint="Agrega productos desde el módulo Productos." />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {filtered.map((p) => (
                  <div key={p.id} className="relative">
                  <button
                    type="button"
                    onClick={() => toggleFav(p.id)}
                    aria-label={favs.includes(p.id) ? `Quitar ${p.name} de favoritos` : `Agregar ${p.name} a favoritos`}
                    aria-pressed={favs.includes(p.id)}
                    className="absolute right-1 top-1 z-10 grid h-9 w-9 place-items-center rounded-full text-[#D99D48] hover:bg-[#FDF3DC]"
                  >
                    <Star size={18} className={favs.includes(p.id) ? "fill-[#D99D48]" : ""} aria-hidden />
                  </button>
                  <button
                    onClick={() => addToCart(p)}
                    disabled={quickAmount != null}
                    aria-label={`Agregar ${p.name}, ${fmtMXN(p.price)}`}
                    className="puestito-touch w-full h-full rounded-xl border border-[#E4D8C3] bg-white p-3 pr-9 text-left hover:border-[#B75D29] hover:shadow-sm transition-[border-color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:hover:border-[#E4D8C3] disabled:active:scale-100"
                  >
                    <p className="text-base font-semibold leading-tight line-clamp-2">{p.name}</p>
                    <p className="text-[#B75D29] font-bold mt-1">
                      {fmtMXN(p.price)}
                      {isWeighed(p.unit) && <span className="text-base font-semibold text-[#3D392F]"> /{unitShort(p.unit)}</span>}
                    </p>
                    {p.inventory && Number(p.inventory.quantity) <= 5 && (
                      <p className="text-base text-amber-600">Stock: {p.inventory.quantity}</p>
                    )}
                  </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Carrito */}
          <Card className="md:col-span-2 p-4 h-fit">
            <h2 className="font-bold mb-3">Ticket ({quickAmount != null ? 1 : cart.reduce((a, i) => a + (isWeighed(i.product.unit) ? 1 : i.qty), 0)})</h2>
            {quickAmount == null && (
            <ul className="space-y-2 max-h-64 overflow-auto">
              {cart.length === 0 && <li className="text-base text-[#3D392F] py-4 text-center">Toca un producto para agregarlo</li>}
              {cart.map((i) => (
                <li key={i.product.id} className="flex items-center gap-2 text-base">
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium">{i.product.name}</p>
                    <p className="text-base text-[#3D392F]">
                      {fmtMXN(i.product.price)} {isWeighed(i.product.unit) ? `/${unitShort(i.product.unit)}` : "c/u"}
                    </p>
                  </div>
                  {isWeighed(i.product.unit) ? (
                    <button
                      type="button"
                      onClick={() => setWeighing(i.product)}
                      aria-label={`Cambiar el peso de ${i.product.name}`}
                      className="puestito-touch rounded-lg border border-[#E4D8C3] px-2.5 py-1.5 text-base font-semibold tnum text-[#302D24] hover:border-[#B75D29]/50"
                    >
                      {formatQty(i.qty, i.product.unit)}
                    </button>
                  ) : (
                  <div className="flex items-center gap-1">
                    <button aria-label={`Quitar uno de ${i.product.name}`} className="puestito-touch h-8 w-8 rounded-lg border border-[#E4D8C3] grid place-items-center text-[#3D392F] hover:border-[#B75D29]/50 active:scale-90 transition-transform" onClick={() => setQty(i.product.id, i.qty - 1)}>−</button>
                    <span className="w-6 text-center text-base font-semibold tnum">{i.qty}</span>
                    <button aria-label={`Agregar uno de ${i.product.name}`} className="puestito-touch h-8 w-8 rounded-lg border border-[#E4D8C3] grid place-items-center text-[#3D392F] hover:border-[#B75D29]/50 active:scale-90 transition-transform" onClick={() => setQty(i.product.id, i.qty + 1)}>+</button>
                  </div>
                  )}
                  <span className="w-16 text-right font-semibold">{fmtMXN(lineTotal(Number(i.product.price), i.qty))}</span>
                </li>
              ))}
            </ul>
            )}

            {quickAmount != null && (
              <div className="rounded-xl bg-[#F7F0E4] border border-[#D99D48]/50 px-3 py-2 text-base flex justify-between">
                <span className="text-stone-600">Venta rápida</span>
                <span className="font-bold">{fmtMXN(quickAmount)}</span>
              </div>
            )}

            {customers.length > 0 && (
              <select
                className={inputCls}
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Cliente: público en general</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>
                ))}
              </select>
            )}

            <div className="border-t border-[#E4D8C3] mt-3 pt-3 space-y-3">
              <div className="flex justify-between font-bold text-lg tnum">
                <span>Total</span><span className="text-[#B75D29]">{fmtMXN(effectiveTotal)}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Método de pago">
                {([
                  { m: "CASH" as const, label: "Efectivo", icon: <Banknote size={15} /> },
                  { m: "CODI" as const, label: "CoDi", icon: <QrCode size={15} /> },
                  { m: "MIXED" as const, label: "Mixto", icon: <Layers size={15} /> },
                  { m: "CARD" as const, label: "Tarjeta", icon: <CreditCard size={15} /> },
                ]).map(({ m, label, icon }) => (
                  <button
                    key={m}
                    onClick={() => setMethod(m)}
                    aria-pressed={method === m}
                    className={`puestito-touch flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-base font-semibold border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${method === m ? "bg-[#B75D29] text-white border-[#B75D29]" : "border-[#E4D8C3] text-[#3D392F] hover:border-[#B75D29]/50 hover:text-[#302D24]"}`}
                  >
                    {icon}{label}
                  </button>
                ))}
              </div>

              {method === "MIXED" && (
                <input
                  className={inputCls}
                  type="number" min="0" step="0.01"
                  placeholder={`Efectivo (máx ${effectiveTotal.toFixed(2)})`}
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                />
              )}

              {error && <p className="text-base text-[#D94B4B] bg-[#FBEAEA] rounded-xl px-3 py-2" role="alert">{error}</p>}
              <Btn className="w-full" onClick={() => void charge()} disabled={busy || (!cart.length && quickAmount == null)}>
                {busy ? "Procesando…" : `Cobrar ${fmtMXN(effectiveTotal)}`}
              </Btn>
            </div>
          </Card>
        </div>
      )}

      {ticketOpen && result?.saleId && (
        <DigitalReceipt saleId={result.saleId} onClose={() => setTicketOpen(false)} />
      )}

      {weighing && (
        <WeightDialog
          product={{ name: weighing.name, price: Number(weighing.price), unit: weighing.unit }}
          initialQty={cart.find((i) => i.product.id === weighing.id)?.qty}
          onConfirm={(qty) => setWeight(weighing, qty)}
          onRemove={
            cart.some((i) => i.product.id === weighing.id)
              ? () => { setQty(weighing.id, 0); setWeighing(null); }
              : undefined
          }
          onClose={() => setWeighing(null)}
        />
      )}
    </div>
  );
}
