"use client";

import { useEffect, useState } from "react";
import { QRCode } from "react-qr-code";
import { Printer } from "lucide-react";
import { Card, PageHeader, Btn, Spinner } from "@/components/puestito/ui";
import { apiFetch } from "@/lib/fetch";

interface PermQr { id: string; qrString: string | null; codiQrId: string | null; status: string }

export default function QrPage() {
  const [stallId, setStallId] = useState("");
  const [stalls, setStalls] = useState<{ id: string; number: string; name: string }[]>([]);
  const stall = stalls.find((s) => s.id === stallId);
  const [qr, setQr] = useState<PermQr | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/v1/dashboard")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setStalls(j.data.stalls);
          if (j.data.stalls.length === 1) setStallId(j.data.stalls[0].id);
        }
      });
  }, []);

  async function generate() {
    if (!stallId) return;
    setLoading(true); setError("");
    const res = await apiFetch("/api/v1/codi/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stallId, amount: 0, permanent: true }),
    });
    const json = await res.json();
    setLoading(false);
    if (!json.ok) { setError(json.error ?? "Error al generar QR"); return; }
    setQr(json.data.qr);
  }

  return (
    <div className="space-y-4 max-w-lg mx-auto">
      <PageHeader title="QR CoDi del puesto" subtitle="Monto abierto: cada pago crea su propio registro" />

      {stalls.length > 1 && (
        <select className="w-full rounded-xl border border-[#E4D8C3] bg-white px-3 py-2.5 text-base" value={stallId} onChange={(e) => { setStallId(e.target.value); setQr(null); }}>
          {stalls.map((s) => <option key={s.id} value={s.id}>Puesto {s.number} — {s.name}</option>)}
        </select>
      )}

      {loading && <Spinner label="Generando QR…" />}
      {error && <p className="text-base text-red-600">{error}</p>}

      {qr?.qrString && (
        <Card className="p-6 text-center space-y-4">
          <p className="font-bold">Comparte este QR con tus clientes. Muestra el importe en tu app bancaria.</p>
          <div className="mx-auto w-64 h-64 bg-white p-4 rounded-2xl border border-[#E4D8C3]">
            <QRCode value={qr.qrString} size={240} />
          </div>
          <p className="text-base text-[#3D392F]">
            ID Banxico: {qr.codiQrId} · {qr.status}
          </p>
          <Btn className="w-full" onClick={() => window.print()}>
            <Printer size={22} aria-hidden /> Imprimir cartel para el puesto
          </Btn>
          <Btn variant="ghost" className="w-full" onClick={generate}>Regenerar</Btn>
        </Card>
      )}

      {/* Cartel imprimible: solo aparece al imprimir (ver .qr-poster en globals.css). */}
      {qr?.qrString && (
        <section className="qr-poster" aria-hidden>
          <p className="qr-poster-kicker">Paga aquí con CoDi</p>
          <h2 className="qr-poster-title">{stall ? `${stall.name} · Puesto ${stall.number}` : "Mi puesto"}</h2>
          <div className="qr-poster-code">
            <QRCode value={qr.qrString} size={420} />
          </div>
          <ol className="qr-poster-steps">
            <li>Abre la app de tu banco</li>
            <li>Escanea el código</li>
            <li>Escribe el monto y confirma</li>
          </ol>
          <p className="qr-poster-foot">Cobros CoDi con Puestito</p>
        </section>
      )}

      {!qr && !loading && (
        <Card className="p-6 text-center space-y-4 text-[#3D392F] text-base">
          <p>
            Este QR permite recibir pagos CoDi de cualquier monto.
            Cada pago genera su propia transacción — no está ligado a una venta.
          </p>
          <Btn onClick={generate} disabled={!stallId}>Generar QR de mi puesto</Btn>
        </Card>
      )}
    </div>
  );
}
