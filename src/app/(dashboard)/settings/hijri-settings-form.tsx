"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { HIJRI_EVENTS, HIJRI_UI, eventLabel, formatHijri, type HijriLocale, type HijriSettings } from "@/lib/hijri";
import { saveHijriSettingsAction } from "@/modules/settings/hijri-action";

export function HijriSettingsForm({ initial, locale }: { initial: HijriSettings; locale: HijriLocale }) {
  const ui = HIJRI_UI[locale];
  const [adjustment, setAdjustment] = useState(initial.adjustment);
  const [events, setEvents] = useState<string[]>(initial.events);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (key: string) =>
    setEvents((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const save = () =>
    startTransition(async () => {
      const r = await saveHijriSettingsAction({ adjustment, events });
      setMsg(r.ok ? ui.saved : r.error ?? "Error");
    });

  return (
    <div className="space-y-6 p-5 text-[15px]">
      <div className="rounded-xl bg-[var(--brand-soft)] p-4">
        <div className="text-sm text-[var(--brand-deep)]">{ui.today}</div>
        <div className="mt-1 text-xl font-semibold text-[var(--brand-deep)]">{formatHijri(new Date(), adjustment, locale)}</div>
      </div>

      <div>
        <div className="font-medium">{ui.adjustment}</div>
        <p className="mt-1 text-sm text-slate-600">{ui.adjHelp}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[-2, -1, 0, 1, 2].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setAdjustment(n)}
              className={`min-w-14 rounded-lg border px-4 py-2 text-[15px] ${adjustment === n ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white" : "border-slate-300 bg-white"}`}
            >
              {n > 0 ? `+${n}` : n}
            </button>
          ))}
          <span className="self-center text-sm text-slate-600">{ui.days}</span>
        </div>
      </div>

      <div>
        <div className="font-medium">{ui.events}</div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {HIJRI_EVENTS.map((e) => (
            <label key={e.key} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
              <input type="checkbox" className="h-5 w-5" checked={events.includes(e.key)} onChange={() => toggle(e.key)} />
              <span>{eventLabel(locale, e.key)}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button type="button" onClick={save} disabled={pending}>{ui.save}</Button>
        {msg && <span className="text-sm text-emerald-700">{msg}</span>}
      </div>
    </div>
  );
}
