import Image from "next/image";
import type { ReactNode } from "react";
import { CanelitoSticker, type CanelitoStickerMotion, type CanelitoStickerName } from "@/components/puestito/canelito-sticker";

/**
 * Canelito explicando algo con sus palabras: para guías, estados vacíos y primeros pasos.
 * Con `sticker` muestra el sticker de la situación; sin él, el avatar de siempre.
 */
export function CanelitoTip({
  title,
  children,
  action,
  sticker,
  motion = "float",
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  sticker?: CanelitoStickerName;
  motion?: CanelitoStickerMotion;
}) {
  return (
    <div className="flex items-center gap-3 rounded-3xl border-2 border-[#E4D3B3] bg-[#FFFBF3] p-4 text-[#302D24]">
      {sticker ? (
        <CanelitoSticker name={sticker} size={96} motion={motion} className="shrink-0 self-center" />
      ) : (
        <Image src="/image/canelito-avatar.png" alt="" width={56} height={56} className="h-14 w-14 shrink-0 self-start rounded-full bg-[#F3E9D7] object-cover" />
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-lg font-bold leading-snug">{title}</p>
        {children && <div className="text-base leading-relaxed text-[#3D392F]">{children}</div>}
        {action}
      </div>
    </div>
  );
}
