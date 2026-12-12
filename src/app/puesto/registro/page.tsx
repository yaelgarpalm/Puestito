import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import OnboardingWizard from "@/components/puestito/onboarding/OnboardingWizard";

export const metadata: Metadata = { title: "Abre tu puesto en Puestito" };
export const dynamic = "force-dynamic";

export default async function PuestitoRegisterPage() {
  const markets = await prisma.market
    .findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, address: true }, orderBy: { name: "asc" }, take: 200 })
    .catch(() => []);
  return <OnboardingWizard markets={markets} />;
}
