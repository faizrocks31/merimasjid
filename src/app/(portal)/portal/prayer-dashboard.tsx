"use client";

import { useEffect, useState } from "react";
import { MoonStar, Sunrise, Sun, CloudSun, Sunset, Moon, Clock, History } from "lucide-react";

type Key = "fajrTime" | "sunriseTime" | "dhuhrTime" | "asrTime" | "maghribTime" | "ishaTime" | "jummahTime";
export type PrayerRow = { key: Key; label: string; time: string | null };

// Same icons and colours as admin Settings → prayer times.
const STYLE: Record<Key, { Icon: React.ComponentType<{ className?: string }>; fg: string; bg: string }> = {
  fajrTime: { Icon: MoonStar, fg: "#3b5bdb", bg: "#e7ecff" },
  sunriseTime: { Icon: Sunrise, fg: "#d9480f", bg: "#fff1e6" },
  dhuhrTime: { Icon: Sun, fg: "#b08900", bg: "#fff8db" },
  asrTime: { Icon: CloudSun, fg: "#e8590c", bg: "#fff0e0" },
  maghribTime: { Icon: Sunset, fg: "#c2255c", bg: "#ffe8ef" },
  ishaTime: { Icon: Moon, fg: "#5f3dc4", bg: "#efe9ff" },
  jummahTime: { Icon: MosqueIcon, fg: "#0b6e4f", bg: "#e3f4ec" },
};

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const to12 = (t: string) => { const [h, m] = t.split(":"); const n = +h; return `${n % 12 || 12}:${m} ${n >= 12 ? "PM" : "AM"}`; };

/** Current IST time as {seconds since midnight, weekday 0=Sun}. */
function istNow() {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short", hour12: false }).formatToParts(new Date());
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? "0";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { sec: (+g("hour") % 24) * 3600 + +g("minute") * 60 + +g("second"), day };
}

export function PrayerDashboard({ rows, title, labels, updated }: {
  rows: PrayerRow[];
  title: string;
  updated?: string | null;
  labels: { next: string; left: string; now: string; hrs: string; min: string; sec: string };
}) {
  const [now, setNow] = useState<ReturnType<typeof istNow> | null>(null);
  useEffect(() => { setNow(istNow()); const id = setInterval(() => setNow(istNow()), 1000); return () => clearInterval(id); }, []);

  const isFriday = now?.day === 5;
  // Daily namaz in order; on Friday Jummah replaces Dhuhr. Sunrise shown but never "next namaz".
  const list = rows.filter((r) => r.time && (r.key === "jummahTime" ? isFriday : !(isFriday && r.key === "dhuhrTime" && rows.some((x) => x.key === "jummahTime" && x.time))));
  const prayers = list.filter((r) => r.key !== "sunriseTime");

  let nextIdx = -1, currentKey: Key | null = null, left = 0;
  if (now && prayers.length) {
    const nowMin = now.sec / 60;
    nextIdx = prayers.findIndex((r) => toMin(r.time!) > nowMin);
    const prev = nextIdx === -1 ? prayers[prayers.length - 1] : nextIdx === 0 ? prayers[prayers.length - 1] : prayers[nextIdx - 1];
    currentKey = prev.key;
    const target = nextIdx === -1 ? toMin(prayers[0].time!) + 1440 : toMin(prayers[nextIdx].time!);
    left = target * 60 - now.sec;
    if (nextIdx === -1) nextIdx = 0;
  }
  const next = nextIdx >= 0 ? prayers[nextIdx] : null;
  const nextStyle = next ? STYLE[next.key] : null;
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;

  return (
    <div className="space-y-2">
    {/* Last updated: shown above the card, larger and highlighted so members notice it. */}
    {updated && (
      <p className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[15px] font-semibold leading-snug text-amber-900 shadow-sm">
        <History className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{updated}</span>
      </p>
    )}
    <section className="overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/5">
      {/* Countdown hero */}
      <div className="relative bg-[var(--brand)] px-5 py-6 text-white">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-12 left-1/3 h-32 w-32 rounded-full bg-amber-300/20" />
        <p className="flex items-center gap-2 text-sm font-medium text-white/85"><Clock className="h-4 w-4" /> {title}</p>
        {next && nextStyle ? (
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/20 backdrop-blur"><nextStyle.Icon className="h-8 w-8" /></span>
              <div>
                <p className="text-sm text-white/80">{labels.next}</p>
                <p className="text-2xl font-bold leading-tight">{next.label}</p>
                <p className="num text-base font-semibold text-amber-200">{to12(next.time!)}</p>
              </div>
            </div>
            <div className="text-end">
              <p className="text-sm text-white/80">{labels.left}</p>
              <div className="num mt-1 flex gap-2" aria-live="polite">
                {[[h, labels.hrs], [m, labels.min], [s, labels.sec]].map(([v, l]) => (
                  <div key={l as string} className="min-w-[60px] rounded-xl bg-white/15 px-2 py-1.5 text-center backdrop-blur">
                    <p className="text-2xl font-bold">{String(v).padStart(2, "0")}</p>
                    <p className="text-[12px] text-white/80">{l}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 h-20" />
        )}
      </div>

      {/* Prayer rows */}
      <ul className="space-y-2 bg-[var(--surface-raised)] p-3 sm:p-4">
        {list.map((r) => {
          const st = STYLE[r.key];
          const isNext = next?.key === r.key;
          const isNow = currentKey === r.key;
          return (
            <li key={r.key}
              className={`flex items-center gap-3 rounded-xl border px-3 py-3 transition ${isNext ? "border-transparent text-white shadow-md" : "border-[var(--border-subtle)] bg-white"}`}
              style={isNext ? { background: `linear-gradient(90deg, ${st.fg}, ${st.fg}cc)` } : isNow ? { borderColor: st.fg, background: st.bg } : undefined}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={isNext ? { background: "rgba(255,255,255,.22)" } : { background: st.bg, color: st.fg }}>
                <st.Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1 text-base font-semibold">{r.label}</span>
              {isNext && <span className="hidden whitespace-nowrap rounded-full bg-white/25 px-2.5 min-[360px]:inline py-0.5 text-[13px] font-semibold">{labels.next}</span>}
              {isNow && !isNext && <span className="hidden whitespace-nowrap rounded-full px-2.5 min-[360px]:inline py-0.5 text-[13px] font-semibold text-white" style={{ background: st.fg }}>{labels.now}</span>}
              <span className={`num whitespace-nowrap text-lg font-bold ${isNext ? "" : "text-[var(--ink)]"}`}>{to12(r.time!)}</span>
            </li>
          );
        })}
      </ul>
    </section>
    </div>
  );
}

function MosqueIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 21V11a8 8 0 0 1 16 0v10" /><path d="M2 21h20" /><path d="M12 3V1" /><path d="M10 21v-4a2 2 0 0 1 4 0v4" />
    </svg>
  );
}
