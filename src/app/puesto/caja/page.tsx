"use client";

import { CanelitoSticker, CanelitoToast } from "@/components/puestito/canelito-sticker";
import { useEffect, useState } from "react";
import { ArrowLeft, Banknote, Landmark, MinusCircle, PlusCircle } from "lucide-react";
import { Card, PageHeader, fmtMXN, inputCls, Spinner } from "@/components/puestito/ui";
import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { apiFetch } from "@/lib/fetch";

interface Session {
  id: string;
  status: string;
  openedAt: string;
  openingFloat: string;
  closedAt: string | null;
  closing: { expectedCash: string; countedCash: string; difference: string } | null;
}
interface Summary {
  openingFloat: string;
  cashSales: string;
  cashIn: string;
  expenses: string;
  refunds: string;
  expectedCash: string;
  codi: string;
  card: string;
  operations: number;
}
type CutStep = "count" | "review" | "done";

const money = (v: string) => (v === "" ? NaN : Number(v));

/** Por qué no cuadra la caja, en palabras del puesto. */
function explainDifference(diff: number): { title: string; tips: string[]; tone: "ok" | "over" | "short" } {
  if (Math.abs(diff) < 0.005) return { title: "¡Cuadra exacto! Tu caja está completa.", tips: [], tone: "ok" };
  if (diff > 0)
    return {
      title: `Te sobran ${fmtMXN(diff)}`,
      tone: "over",
      tips: [
        "¿Cobraste algo en efectivo sin registrarlo en Puestito?",
        "¿Te dieron dinero para cambio y no lo anotaste como entrada?",
        "¿Diste menos cambio del que tocaba?",
      ],
    };
  return {
    title: `Te faltan ${fmtMXN(Math.abs(diff))}`,
    tone: "short",
    tips: [
      "¿Pagaste algo con dinero de la caja (bolsas, hielo, flete) y no lo anotaste como gasto?",
      "¿Diste cambio de más?",
      "¿Alguna venta se cobró con CoDi pero la registraste como efectivo?",
    ],
  };
}

export default function CajaPage() {
  const [stallId, setStallId] = useState("");
  const [stalls, setStalls] = useState<{ id: string; number: string; name: string }[]>([]);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [float, setFloat] = useState("");
  const [move, setMove] = useState<{ type: "CASH_OUT" | "CASH_IN"; amount: string; description: string } | null>(null);
  const [cut, setCut] = useState<CutStep | null>(null);
  const [counted, setCounted] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [closed, setClosed] = useState<{ expected: string; counted: string; difference: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [moveSaved, setMoveSaved] = useState(false);

  async function load(sid: string) {
    const res = await apiFetch(`/api/v1/cash/sessions?stallId=${sid}`);
    if (res.status === 403) {
      setDenied(true);
      setSessions([]);
      return;
    }
    const j = await res.json();
    setSessions(j.ok ? j.data.sessions : []);
  }

  useEffect(() => {
    apiFetch("/api/v1/dashboard")
      .then((r) => r.json())
      .then((j) => {
        if (!j.ok || !j.data.stalls.length) {
          setSessions([]);
          return;
        }
        setStalls(j.data.stalls);
        setStallId(j.data.stalls[0].id);
        void load(j.data.stalls[0].id);
      })
      .catch(() => {
        setError("No hay señal. La caja necesita conexión para abrir o cerrar.");
        setSessions([]);
      });
  }, []);

  const openSession = sessions?.find((s) => s.status === "OPEN");
  const history = (sessions ?? []).filter((s) => s.status === "CLOSED").slice(0, 7);

  async function post(url: string, body: unknown): Promise<{ ok: boolean; data?: unknown; error?: string }> {
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return (await res.json()) as { ok: boolean; data?: unknown; error?: string };
    } catch {
      return { ok: false, error: "No hay señal. Intenta de nuevo en un momento." };
    } finally {
      setBusy(false);
    }
  }

  async function openCash() {
    const r = await post("/api/v1/cash/sessions", { stallId, openingFloat: Number(float || 0) });
    if (!r.ok) return setError(r.error ?? "No se pudo abrir la caja");
    setFloat("");
    void load(stallId);
  }

  async function saveMove() {
    if (!openSession || !move || !(Number(move.amount) > 0)) return;
    const r = await post("/api/v1/cash/movements", { cashSessionId: openSession.id, type: move.type, amount: Number(move.amount), description: move.description || undefined });
    if (!r.ok) return setError(r.error ?? "No se pudo guardar");
    setMove(null);
    setMoveSaved(true);
    setTimeout(() => setMoveSaved(false), 2600);
  }

  async function startCut() {
    if (!openSession) return;
    setCut("count");
    setCounted("");
    setSummary(null);
    const res = await apiFetch(`/api/v1/cash/sessions/${openSession.id}/preview`).catch(() => null);
    const j = res ? await res.json() : null;
    if (j?.ok) setSummary(j.data.summary);
    else setError("No pudimos calcular tu caja. Revisa tu conexión.");
  }

  async function confirmCut() {
    if (!openSession) return;
    const r = await post(`/api/v1/cash/sessions/${openSession.id}/close`, { countedCash: Number(counted) });
    if (!r.ok) return setError(r.error ?? "No se pudo cerrar la caja");
    const closing = (r.data as { closing: { expectedCash: string; countedCash: string; difference: string } }).closing;
    setClosed({ expected: closing.expectedCash, counted: closing.countedCash, difference: closing.difference });
    setCut("done");
    void load(stallId);
  }

  if (sessions === null) return <Spinner label="Cargando tu caja…" />;

  if (denied) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <PageHeader title="Caja" />
        <CanelitoTip title="La caja la maneja el dueño del puesto" sticker="hola-1">Tú puedes cobrar sin problema. Para abrir o cerrar la caja pídele al dueño que entre con su cuenta.</CanelitoTip>
      </div>
    );
  }

  // ─── Corte guiado ───
  if (cut && openSession) {
    const diff = summary ? money(counted) - Number(summary.expectedCash) : 0;
    const explain = explainDifference(diff);
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <button type="button" onClick={() => setCut(null)} className="inline-flex min-h-12 items-center gap-1 text-lg font-semibold">
          <ArrowLeft size={22} aria-hidden /> Volver a la caja
        </button>

        {cut === "count" && (
          <Card className="space-y-4 p-5">
            <p className="text-base font-bold text-[#7A3A14]">Corte de caja · paso 1 de 2</p>
            <h1 className="text-2xl font-extrabold text-[#302D24]">Cuenta billetes y monedas. ¿Cuánto efectivo tienes en la caja?</h1>
            <label className="block">
              <span className="sr-only">Efectivo contado</span>
              <input
                autoFocus
                inputMode="decimal"
                value={counted}
                onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0.00"
                className="min-h-16 w-full rounded-2xl border-2 border-[#302D24]/30 bg-white px-4 text-3xl font-extrabold tabular-nums outline-none focus:border-[#B75D29]"
              />
            </label>
            <p className="text-base text-[#3D392F]">Cuenta solo lo que está físicamente en tu caja. Lo de CoDi y tarjeta no va aquí: eso llega a tu banco.</p>
            {error && <p role="alert" className="rounded-2xl bg-[#FBEAEA] p-3 text-base font-semibold text-[#7A1F1F]">{error}</p>}
            <button
              type="button"
              disabled={!Number.isFinite(money(counted)) || !summary}
              onClick={() => setCut("review")}
              className="min-h-16 w-full rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white disabled:opacity-50"
            >
              {summary ? "Ver si cuadra" : "Calculando…"}
            </button>
          </Card>
        )}

        {cut === "review" && summary && (
          <>
            <p className="text-base font-bold text-[#7A3A14]">Corte de caja · paso 2 de 2</p>
            <Card className="space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#302D24]">
                <Banknote size={24} aria-hidden /> Efectivo en tu caja
              </h2>
              <dl className="space-y-2 text-lg">
                <Row label="Empezaste con" value={summary.openingFloat} />
                <Row label="Ventas en efectivo" value={summary.cashSales} sign="+" />
                {Number(summary.cashIn) > 0 && <Row label="Entradas de dinero" value={summary.cashIn} sign="+" />}
                {Number(summary.expenses) > 0 && <Row label="Gastos y retiros" value={summary.expenses} sign="−" />}
                {Number(summary.refunds) > 0 && <Row label="Devoluciones" value={summary.refunds} sign="−" />}
                <div className="border-t-2 border-[#E4D3B3] pt-2">
                  <Row label="Debería haber" value={summary.expectedCash} strong />
                  <Row label="Contaste" value={String(money(counted))} strong />
                </div>
              </dl>
            </Card>

            <div
              role="status"
              className={`rounded-3xl p-5 ${explain.tone === "ok" ? "bg-[#E6F3EC] text-[#14532D]" : "border-2 border-[#D99D48] bg-[#FFF1D6] text-[#5C3B00]"}`}
            >
              <p className="flex items-center gap-3 text-xl font-extrabold">
                <CanelitoSticker key={explain.tone} name={explain.tone === "ok" ? "todo-listo" : "revisando"} size={80} motion={explain.tone === "ok" ? "pop" : "float"} className="shrink-0" />
                {explain.title}
              </p>
              {explain.tips.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-6 text-lg">
                  {explain.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
              {explain.tone !== "ok" && <p className="mt-2 text-lg">Puedes volver, anotar el gasto que faltó y hacer el corte otra vez.</p>}
            </div>

            <Card className="space-y-2 p-5">
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#302D24]">
                <Landmark size={24} aria-hidden /> No está en tu caja: llega a tu banco
              </h2>
              <Row label="CoDi" value={summary.codi} />
              {Number(summary.card) > 0 && <Row label="Tarjeta" value={summary.card} />}
            </Card>

            {error && <p role="alert" className="rounded-2xl bg-[#FBEAEA] p-3 text-base font-semibold text-[#7A1F1F]">{error}</p>}
            <div className="grid gap-2">
              <button type="button" disabled={busy} onClick={() => void confirmCut()} className="min-h-16 rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white disabled:opacity-50">
                {busy ? "Cerrando…" : "Cerrar la caja"}
              </button>
              <button type="button" onClick={() => setCut("count")} className="min-h-14 rounded-2xl border-2 border-[#302D24] text-lg font-bold">
                Contar otra vez
              </button>
            </div>
          </>
        )}

        {cut === "done" && closed && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-2 rounded-3xl bg-[#1E7A4C] p-6 text-center text-white">
              <span className="grid h-36 w-36 place-items-center rounded-full bg-[#F7F0E4]">
                <CanelitoSticker name={Math.abs(Number(closed.difference)) < 0.005 ? "listo" : "gracias"} size={120} motion="pop" />
              </span>
              <p className="text-2xl font-extrabold">Caja cerrada</p>
              <p className="text-lg">
                Contaste {fmtMXN(closed.counted)}
                {Math.abs(Number(closed.difference)) >= 0.005 ? ` · diferencia de ${fmtMXN(closed.difference)}` : " · cuadró exacto"}
              </p>
            </div>
            <button type="button" onClick={() => setCut(null)} className="min-h-16 w-full rounded-2xl bg-[#302D24] text-xl font-extrabold text-white">
              Listo
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <PageHeader title="Caja" subtitle="Abre en la mañana, anota gastos y haz tu corte al cerrar" />
      <CanelitoToast show={moveSaved} sticker="movimiento-guardado" text="Movimiento guardado" />

      {stalls.length > 1 && (
        <select aria-label="Puesto" className={inputCls} value={stallId} onChange={(e) => { setStallId(e.target.value); void load(e.target.value); }}>
          {stalls.map((s) => (
            <option key={s.id} value={s.id}>
              Puesto {s.number}
            </option>
          ))}
        </select>
      )}
      {error && <p role="alert" className="rounded-2xl bg-[#FBEAEA] p-3 text-base font-semibold text-[#7A1F1F]">{error}</p>}

      {!openSession ? (
        <>
          {history.length === 0 && (
            <CanelitoTip title="Abre tu caja para llevar las cuentas claras" sticker="apertura-de-caja">
              Dime con cuánto efectivo empiezas (el cambio que traes). Al final del día te ayudo a ver si cuadra.
            </CanelitoTip>
          )}
          <Card className="space-y-3 p-5">
            <h2 className="text-xl font-extrabold text-[#302D24]">¿Con cuánto efectivo empiezas hoy?</h2>
            <div className="grid grid-cols-4 gap-2">
              {[0, 200, 500, 1000].map((v) => (
                <button key={v} type="button" onClick={() => setFloat(String(v))} className={`min-h-14 rounded-2xl border-2 text-lg font-bold ${float === String(v) ? "border-[#302D24] bg-[#302D24] text-white" : "border-[#302D24]/30"}`}>
                  ${v}
                </button>
              ))}
            </div>
            <input aria-label="Otro monto inicial" inputMode="decimal" className={inputCls} placeholder="Otro monto" value={float} onChange={(e) => setFloat(e.target.value.replace(/[^\d.]/g, ""))} />
            <button type="button" onClick={() => void openCash()} disabled={busy || !stallId || float === ""} className="min-h-16 w-full rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white disabled:opacity-50">
              {busy ? "Abriendo…" : "Abrir caja"}
            </button>
          </Card>
        </>
      ) : (
        <>
          <Card className="space-y-1 p-5">
            <p className="text-lg font-bold text-[#1E7A4C]">Caja abierta desde las {new Date(openSession.openedAt).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}</p>
            <p className="text-lg text-[#302D24]">Empezaste con {fmtMXN(openSession.openingFloat)}</p>
          </Card>

          <button type="button" onClick={() => void startCut()} className="min-h-16 w-full rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white">
            Hacer corte de caja
          </button>

          {move ? (
            <Card className="space-y-3 p-5">
              <h2 className="text-xl font-extrabold text-[#302D24]">{move.type === "CASH_OUT" ? "¿Cuánto sacaste de la caja?" : "¿Cuánto dinero metiste a la caja?"}</h2>
              <input autoFocus aria-label="Monto" inputMode="decimal" className={inputCls} placeholder="0.00" value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value.replace(/[^\d.]/g, "") })} />
              <input aria-label="Para qué fue" className={inputCls} placeholder={move.type === "CASH_OUT" ? "¿Para qué? (bolsas, flete, comida…)" : "¿De dónde? (cambio, préstamo…)"} value={move.description} onChange={(e) => setMove({ ...move, description: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setMove(null)} className="min-h-14 rounded-2xl border-2 border-[#302D24] text-lg font-bold">
                  Cancelar
                </button>
                <button type="button" disabled={busy || !(Number(move.amount) > 0)} onClick={() => void saveMove()} className="min-h-14 rounded-2xl bg-[#302D24] text-lg font-bold text-white disabled:opacity-50">
                  Guardar
                </button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setMove({ type: "CASH_OUT", amount: "", description: "" })} className="inline-flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 border-[#302D24] bg-white text-lg font-bold">
                <MinusCircle size={22} aria-hidden /> Anotar gasto
              </button>
              <button type="button" onClick={() => setMove({ type: "CASH_IN", amount: "", description: "" })} className="inline-flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 border-[#302D24] bg-white text-lg font-bold">
                <PlusCircle size={22} aria-hidden /> Meter dinero
              </button>
            </div>
          )}
        </>
      )}

      {history.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-2 text-xl font-extrabold text-[#302D24]">Tus últimos cortes</h2>
          <ul className="divide-y-2 divide-[#EFE3C9]">
            {history.map((s) => {
              const d = Number(s.closing?.difference ?? 0);
              return (
                <li key={s.id} className="flex items-center justify-between gap-2 py-3 text-lg">
                  <span>{new Date(s.openedAt).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className={`font-bold ${Math.abs(d) < 0.005 ? "text-[#1E7A4C]" : "text-[#7A1F1F]"}`}>
                    {Math.abs(d) < 0.005 ? "Cuadró" : d > 0 ? `Sobró ${fmtMXN(d)}` : `Faltó ${fmtMXN(Math.abs(d))}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Row({ label, value, sign, strong }: { label: string; value: string; sign?: "+" | "−"; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 text-lg ${strong ? "font-extrabold" : ""}`}>
      <dt>
        {sign ? `${sign} ` : ""}
        {label}
      </dt>
      <dd className="tabular-nums">{fmtMXN(value)}</dd>
    </div>
  );
}
