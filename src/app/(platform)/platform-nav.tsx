"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, PlusCircle } from "lucide-react";
import { cn } from "@/lib/cn";

type Labels = { masjids: string; addMasjid: string };

/** Platform menu: a sidebar on large screens, a bar at the bottom on phones. */
export function PlatformNav({ labels, variant }: { labels: Labels; variant: "sidebar" | "bottom" }) {
  const pathname = usePathname();
  const isNew = pathname.startsWith("/platform/masjids/new");
  const items = [
    { href: "/platform", label: labels.masjids, icon: Building2, active: !isNew },
    { href: "/platform/masjids/new", label: labels.addMasjid, icon: PlusCircle, active: isNew },
  ];

  if (variant === "sidebar") {
    return (
      <nav className="flex flex-col gap-0.5 px-3 py-4" aria-label="Platform">
        {items.map(({ href, label, icon: Icon, active }) => (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-base transition-colors",
              active
                ? "bg-[var(--brand-soft)] font-medium text-[var(--brand-deep)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]",
            )}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Platform"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 border-t border-[var(--border-subtle)] bg-[var(--surface-raised)] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs",
            active ? "font-semibold text-[var(--brand-deep)]" : "text-[var(--ink-muted)]",
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
