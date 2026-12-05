"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, CalendarClock, ReceiptText, Bell, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/portal", key: "overview", Icon: Home, c: "#059669", s: "#d1fae5" },
  { href: "/portal/dues", key: "dues", Icon: CalendarClock, c: "#dc2626", s: "#fee2e2" },
  { href: "/portal/receipts", key: "receipts", Icon: ReceiptText, c: "#7c3aed", s: "#ede9fe" },
  { href: "/portal/notifications", key: "notifications", Icon: Bell, c: "#d97706", s: "#fef3c7" },
  { href: "/portal/profile", key: "profile", Icon: UserRound, c: "#2563eb", s: "#dbeafe" },
];

// Phones: Home, Dues, raised Qibla button, Receipts, Profile. Notifications moves to the header bell.
const byKey = (k: string) => ITEMS.find((i) => i.key === k)!;
const MOBILE = [byKey("overview"), byKey("dues"), "qibla" as const, byKey("receipts"), byKey("profile")];

/** Desktop: tabs under the header. Phones: app-style bottom tab bar (same look as the admin bottom menu). */
export function PortalNav({ labels }: { labels: Record<string, string> }) {
  // A receipt opened from "My receipts" keeps that tab highlighted.
  const raw = usePathname();
  const pathname = raw.startsWith("/receipts") ? "/portal/receipts" : raw;
  return (
    <>
      <nav className="mx-auto hidden max-w-4xl gap-1 px-3 pb-2 lg:flex" aria-label="Portal">
        {ITEMS.map(({ href, key, Icon }) => {
          const active = pathname === href;
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors",
                active ? "bg-[var(--brand-soft)] font-semibold text-[var(--brand-deep)]" : "text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]")}>
              <Icon className="h-4 w-4" /> {labels[key]}
            </Link>
          );
        })}
      </nav>
      <style>{`
        /* Card flip done with 2D scaleX + swap: works on every phone, incl. old Android/WebView where
           preserve-3d / backface-visibility are missing or buggy (the 3D version did not flip there). */
        .qibla-flip{position:relative}
        .qibla-face{-webkit-animation:qiblaFront 6s ease-in-out infinite;animation:qiblaFront 6s ease-in-out infinite}
        .qibla-back{opacity:0;-webkit-animation-name:qiblaBack;animation-name:qiblaBack}
        @-webkit-keyframes qiblaFront{0%,40%{-webkit-transform:scaleX(1);opacity:1}45%{-webkit-transform:scaleX(0);opacity:1}45.1%,94.9%{-webkit-transform:scaleX(0);opacity:0}95%{-webkit-transform:scaleX(0);opacity:1}100%{-webkit-transform:scaleX(1);opacity:1}}
        @keyframes qiblaFront{0%,40%{transform:scaleX(1);opacity:1}45%{transform:scaleX(0);opacity:1}45.1%,94.9%{transform:scaleX(0);opacity:0}95%{transform:scaleX(0);opacity:1}100%{transform:scaleX(1);opacity:1}}
        @-webkit-keyframes qiblaBack{0%,44.9%{-webkit-transform:scaleX(0);opacity:0}45%{-webkit-transform:scaleX(0);opacity:1}50%,90%{-webkit-transform:scaleX(1);opacity:1}95%{-webkit-transform:scaleX(0);opacity:1}95.1%,100%{-webkit-transform:scaleX(0);opacity:0}}
        @keyframes qiblaBack{0%,44.9%{transform:scaleX(0);opacity:0}45%{transform:scaleX(0);opacity:1}50%,90%{transform:scaleX(1);opacity:1}95%{transform:scaleX(0);opacity:1}95.1%,100%{transform:scaleX(0);opacity:0}}
        @media (prefers-reduced-motion: reduce){.qibla-face{-webkit-animation:none;animation:none}.qibla-back{display:none}}
      `}</style>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-tile)] bg-[var(--surface-card)] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:hidden" aria-label="Portal">
        <div className="mx-auto flex max-w-lg items-end">
          {MOBILE.map((item) => {
            if (item === "qibla") {
              const active = pathname === "/portal/qibla";
              return (
                <Link key="qibla" href="/portal/qibla" aria-current={active ? "page" : undefined}
                  className="flex flex-1 flex-col items-center gap-1 pb-1.5 text-[12px] font-bold" style={{ color: "#0f766e" }}>
                  <span className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-[var(--surface-card)]"
                    style={{ background: "linear-gradient(135deg,#0f766e,#14b8a6)" }}>
                    <span className="qibla-flip relative h-[34px] w-[34px]">
                      <span className="qibla-face absolute inset-0 flex items-center justify-center"><KaabaGlyph /></span>
                      <span className="qibla-face qibla-back absolute inset-0 flex items-center justify-center"><CompassGlyph /></span>
                    </span>
                  </span>
                  <span className="max-w-full truncate px-1">{labels.qibla}</span>
                </Link>
              );
            }
            const { href, key, Icon, c, s: soft } = item;
            const active = pathname === href;
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className="flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 py-1.5 text-[12px]"
                style={{ color: active ? c : "#64748b", fontWeight: active ? 700 : 500 }}>
                <span className={cn("flex h-9 w-12 items-center justify-center rounded-2xl transition-all duration-200", active && "-translate-y-0.5 shadow-md")}
                  style={active ? { background: c, color: "#fff" } : { background: soft, color: c }}>
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} />
                </span>
                <span className="max-w-full truncate px-1">{labels[key]}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

/** Small Kaaba glyph for the raised Qibla button. */
function KaabaGlyph() {
  return (
    <svg width="34" height="34" viewBox="2 3 28 28" aria-hidden="true">
      <path d="M5 10 L16 6 L27 10 L27 25 L16 29 L5 25 Z" fill="#0a0a0a" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M5 10 L16 14 L27 10" fill="none" stroke="#fff" strokeWidth="1" opacity="0.6" />
      <path d="M16 14 L16 29" stroke="#fff" strokeWidth="1" opacity="0.6" />
      <path d="M5 13.5 L16 17.5 L27 13.5" fill="none" stroke="#facc15" strokeWidth="2.6" />
      <path d="M19.5 21 L23 19.8 L23 26.5 L19.5 27.7 Z" fill="#facc15" />
    </svg>
  );
}

/** Red/black needle compass, same size as the Kaaba glyph. */
function CompassGlyph() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#fff" stroke="#0f172a" strokeWidth="1.6" />
      {[0, 90, 180, 270].map((a) => <path key={a} d="M16 3.5 L16 6" stroke="#0f172a" strokeWidth="1.6" transform={`rotate(${a} 16 16)`} />)}
      <path d="M16 6 L19.5 16 L12.5 16 Z" fill="#dc2626" />
      <path d="M16 26 L19.5 16 L12.5 16 Z" fill="#111827" />
      <circle cx="16" cy="16" r="1.8" fill="#fff" stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}
