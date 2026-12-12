"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import DigitalReceipt from "@/components/puestito/digital-receipt";

/** Consulta posterior del ticket digital de una venta. */
export default function VentaTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="space-y-4">
      <Link
        href="/puesto/ventas"
        aria-label="Volver a ventas"
        className="inline-flex items-center gap-1.5 text-base font-semibold text-[#B75D29] hover:underline print:hidden"
      >
        <ArrowLeft size={16} aria-hidden /> Ventas
      </Link>
      <DigitalReceipt saleId={id} variant="page" />
    </div>
  );
}
