import { getDictionary } from "@/i18n";
import { requirePortalMember } from "@/modules/portal/queries";
import { QiblaCard } from "../qibla-card";
import { KaabaScene } from "./kaaba-scene";

export const dynamic = "force-dynamic";

export default async function PortalQiblaPage() {
  await requirePortalMember();
  const { locale } = await getDictionary();
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-11rem)] max-w-md flex-col gap-4">
      <div className="relative flex-1 overflow-hidden rounded-3xl shadow-lg" style={{ minHeight: 300 }}>
        <KaabaScene />
        <div className="absolute inset-x-0 bottom-0 p-4 text-center text-white" style={{ background: "linear-gradient(transparent, rgba(2,6,23,.85))" }}>
          <p className="text-xl font-bold">ٱلْكَعْبَة</p>
          <p className="text-sm text-white/85">{locale === "en" ? "Masjid al-Haram, Makkah" : locale === "ur" ? "مسجد الحرام، مکہ" : "मस्जिद अल-हराम, मक्का"}</p>
        </div>
      </div>
      <QiblaCard locale={locale} />
    </div>
  );
}
