import { notFound } from "next/navigation";
import { initLocale } from "@/i18n/locale";

// أي مسار ما إله صفحة ← not-found.tsx المحلي (عربي، جوا الـ layout)
export default async function CatchAllPage({ params }: { params: Promise<{ locale: string }> }) {
  await initLocale(params);
  notFound();
}
