import StoreShell from "@/components/puestito/StoreShell";
import { displayFont } from "@/app/fonts";

export const metadata = {
  title: { default: "Puestito Mercados", template: "%s · Puestito Mercados" },
};

export default function MercadosLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={displayFont.variable}>
      <StoreShell>{children}</StoreShell>
    </div>
  );
}
