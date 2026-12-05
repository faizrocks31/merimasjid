import { Moon } from "lucide-react";
import { HIJRI_UI, formatHijri, upcomingHijriEvents, type HijriLocale, type HijriSettings } from "@/lib/hijri";

// Rotating chip colours, matching the admin tile palette.
const CHIP = [
  "bg-emerald-50 text-emerald-800 border-emerald-200",
  "bg-amber-50 text-amber-800 border-amber-200",
  "bg-indigo-50 text-indigo-800 border-indigo-200",
  "bg-rose-50 text-rose-800 border-rose-200",
  "bg-sky-50 text-sky-800 border-sky-200",
];

export function HijriCard({ settings, locale }: { settings: HijriSettings; locale: HijriLocale }) {
  const ui = HIJRI_UI[locale];
  const now = new Date();
  const events = upcomingHijriEvents(now, settings, locale);
  const todayFmt = new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN-u-nu-latn`, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const dateFmt = new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN`, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const left = (n: number) => (n === 0 ? ui.todayEvt : n === 1 ? ui.tomorrow : ui.daysLeft.replace("{n}", String(n)));

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]">
      {/* Today: one compact row */}
      <div className="flex items-center gap-3 bg-gradient-to-r from-[var(--brand)] to-emerald-600 px-4 py-3 text-white">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20"><Moon className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="text-base font-bold leading-tight">{formatHijri(now, settings.adjustment, locale)}</p>
          <p className="text-sm text-white/85">{ui.today} · {todayFmt.format(now)}</p>
        </div>
      </div>
      {/* Upcoming: one horizontal row of chips */}
      {events.length > 0 && (
        <div className="px-3 py-2.5">
          <p className="mb-1.5 px-1 text-sm font-semibold text-[var(--ink-muted)]">{ui.upcoming}</p>
          <ul className="-mx-3 flex snap-x gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
            {events.map((e, i) => (
              <li key={e.key} className={`w-[150px] shrink-0 snap-start rounded-xl border px-3 py-2 ${CHIP[i % CHIP.length]}`}>
                <p className="truncate text-[15px] font-bold">{e.label}</p>
                <p className="truncate text-[13px] opacity-80">{e.hijri} · {dateFmt.format(e.date)}</p>
                <p className="mt-1 inline-block rounded-full bg-white/80 px-2 text-[13px] font-semibold">{left(e.daysLeft)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
