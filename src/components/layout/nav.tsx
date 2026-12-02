"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, HandCoins, ReceiptText, Wallet, BarChart3, Settings,
  ShieldCheck, ScrollText, Hourglass, CalendarHeart, CalendarPlus, LayoutGrid, X, Landmark,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { ROLES, type Role } from "@/lib/constants";
import { can, type Permission } from "@/lib/permissions";

type Labels = Record<string, string>;

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  /** Icon colour on the dark sidebar. */
  color: string;
  /** Soft tile colours for the mobile "More" panel. */
  tile: string;
};

type NavGroup = { title: string; items: NavItem[] };

/**
 * The menu in three groups: everyday work, accounts, and setup.
 * Every place in the app (sidebar, bottom bar, "More" panel) reads this list.
 */
function groups(labels: Labels): NavGroup[] {
  return [
    {
      title: labels.groupDaily,
      items: [
        { href: "/dashboard", label: labels.dashboard, icon: LayoutDashboard, color: "text-emerald-300", tile: "bg-emerald-50 text-emerald-700" },
        { href: "/collections/new", label: labels.receivePayment, icon: HandCoins, permission: "payment:create", color: "text-amber-300", tile: "bg-amber-50 text-amber-700" },
        { href: "/collections/jumma", label: labels.jumma, icon: Landmark, permission: "payment:create", color: "text-lime-300", tile: "bg-lime-50 text-lime-700" },
        { href: "/expenses", label: labels.addExpense, icon: Wallet, permission: "expense:create", color: "text-rose-300", tile: "bg-rose-50 text-rose-700" },
      ],
    },
    {
      title: labels.groupAccounts,
      items: [
        { href: "/members", label: labels.members, icon: Users, permission: "member:read", color: "text-sky-300", tile: "bg-sky-50 text-sky-700" },
        { href: "/collections/due-status", label: labels.dues, icon: Hourglass, permission: "collection:read", color: "text-orange-300", tile: "bg-orange-50 text-orange-700" },
        { href: "/collections/events", label: labels.events, icon: CalendarHeart, permission: "collection:read", color: "text-pink-300", tile: "bg-pink-50 text-pink-700" },
        { href: "/transactions", label: labels.transactions, icon: ReceiptText, permission: "payment:read", color: "text-violet-300", tile: "bg-violet-50 text-violet-700" },
        { href: "/reports", label: labels.reports, icon: BarChart3, permission: "report:read", color: "text-cyan-300", tile: "bg-cyan-50 text-cyan-700" },
      ],
    },
    {
      title: labels.groupSetup,
      items: [
        { href: "/collections/generate", label: labels.generateDues, icon: CalendarPlus, permission: "collection:write", color: "text-indigo-300", tile: "bg-indigo-50 text-indigo-700" },
        { href: "/settings", label: labels.settings, icon: Settings, permission: "settings:write", color: "text-slate-300", tile: "bg-slate-100 text-slate-700" },
        { href: "/staff", label: labels.staff, icon: ShieldCheck, permission: "staff:manage", color: "text-teal-300", tile: "bg-teal-50 text-teal-700" },
        { href: "/audit", label: labels.auditLog, icon: ScrollText, permission: "audit:read", color: "text-stone-300", tile: "bg-stone-100 text-stone-700" },
      ],
    },
  ];
}

function visibleGroups(role: Role, labels: Labels): NavGroup[] {
  return groups(labels)
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(role, i.permission)) }))
    .filter((g) => g.items.length > 0);
}

/** Receipts live outside /transactions but belong to it in the menu. */
function navPath(pathname: string) {
  return pathname.startsWith("/receipts") ? "/transactions" : pathname;
}

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
}

export function SidebarNav({ role, labels }: { role: Role; labels: Labels }) {
  const pathname = navPath(usePathname());
  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 py-3" aria-label="Main">
      {visibleGroups(role, labels).map((g, gi) => (
        <div key={g.title} className={cn("flex flex-col gap-0.5", gi > 0 && "mt-2 border-t border-white/10 pt-2")}>
          <p className="px-1 pb-0.5 text-center text-[8.5px] font-semibold uppercase tracking-wider text-white/45">{g.title}</p>
          {g.items.map(({ href, label, icon: Icon, color }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                title={label}
                className={cn(
                  "group relative flex flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 transition-all duration-200",
                  active ? "bg-white/15 text-white shadow-lg" : "text-white/70 hover:bg-white/10",
                )}
              >
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-xl transition-all", active ? "scale-110 text-white" : color)}>
                  <Icon className="h-5 w-5 shrink-0" />
                </span>
                <span className="line-clamp-2 max-w-full text-center font-manrope text-[9px] font-medium leading-snug">{label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** Phones: four places and a big "Take payment" button, plus a "More" panel. */
export function MobileNav({ role, labels }: { role: Role; labels: Labels }) {
  const pathname = navPath(usePathname());
  const [moreOpen, setMoreOpen] = useState(false);
  const all = visibleGroups(role, labels).flatMap((g) => g.items);
  const find = (href: string) => all.find((i) => i.href === href);
  const left = [find("/dashboard"), find("/members")].filter(Boolean) as NavItem[];
  const pay = find("/collections/new");
  const right = [find("/collections/due-status")].filter(Boolean) as NavItem[];
  const barHrefs = new Set([...left, ...right, pay].filter(Boolean).map((i) => i!.href));
  const moreGroups = visibleGroups(role, labels)
    .map((g) => ({ ...g, items: g.items.filter((i) => !barHrefs.has(i.href)) }))
    .filter((g) => g.items.length > 0);
  const moreActive = moreGroups.some((g) => g.items.some((i) => isActive(pathname, i.href)));

  // Close the panel after navigating, and with the Escape key.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const barItem = (item: NavItem) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium",
          active ? "text-[var(--brand-primary)]" : "text-[var(--ink-muted-new)]",
        )}
      >
        <span className={cn("flex h-8 w-12 items-center justify-center rounded-full transition-colors", active && "bg-[var(--brand-soft)]")}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="max-w-full truncate px-1">{item.label}</span>
      </Link>
    );
  };

  return (
    <>
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-tile)] bg-[var(--surface-card)] pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Primary"
      >
        <div className="flex items-end">
          {left.map(barItem)}
          {pay ? (
            <Link
              href={pay.href}
              aria-current={isActive(pathname, pay.href) ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-1 pb-2 text-[11px] font-semibold text-[var(--brand-primary)]"
            >
              <span className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white shadow-lg ring-4 ring-[var(--surface-card)]">
                <HandCoins className="h-6 w-6" />
              </span>
              <span className="max-w-full truncate px-1">{pay.label}</span>
            </Link>
          ) : null}
          {right.map(barItem)}
          {moreGroups.length > 0 ? (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium",
                moreActive ? "text-[var(--brand-primary)]" : "text-[var(--ink-muted-new)]",
              )}
            >
              <span className={cn("flex h-8 w-12 items-center justify-center rounded-full", moreActive && "bg-[var(--brand-soft)]")}>
                <LayoutGrid className="h-5 w-5" />
              </span>
              <span>{labels.more}</span>
            </button>
          ) : null}
        </div>
      </nav>

      {moreOpen ? (
        <div className="no-print fixed inset-0 z-40 flex items-end bg-black/40 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={labels.more}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80vh] w-full overflow-y-auto rounded-t-3xl bg-[var(--surface-card)] px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="mx-auto h-1.5 w-10 rounded-full bg-[var(--border-tile)]" aria-hidden="true" />
            </div>
            <div className="mb-1 flex justify-end">
              <button type="button" onClick={() => setMoreOpen(false)} aria-label={labels.close} className="rounded-full p-1.5 text-[var(--ink-muted-new)] hover:bg-[var(--surface-field)]">
                <X className="h-5 w-5" />
              </button>
            </div>
            {moreGroups.map((g) => (
              <div key={g.title} className="mb-4">
                <p className="mb-2 text-xs font-semibold text-[var(--ink-muted-new)]">{g.title}</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {g.items.map(({ href, label, icon: Icon, tile }) => {
                    const active = isActive(pathname, href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setMoreOpen(false)}
                        className={cn(
                          "flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-[12px] font-medium text-[var(--ink-primary)] transition-colors",
                          active ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]" : "border-[var(--border-tile)] bg-[var(--surface-card)] active:bg-[var(--surface-field)]",
                        )}
                      >
                        <span className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", tile)}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="leading-tight">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

export { ROLES };
