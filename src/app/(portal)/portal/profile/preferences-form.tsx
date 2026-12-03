"use client";

import { useActionState, useState } from "react";
import { AnalogTimePicker } from "@/components/forms/AnalogTimePicker";
import { Save, Send, BellRing, Mail, MoonStar } from "lucide-react";
import { updatePreferencesAction, type PreferencesState } from "@/modules/portal/actions";

type Labels = Record<string, string>;

const TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Karachi",
  "Asia/Dhaka",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Tokyo",
  "Asia/Riyadh",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "UTC",
];

function Notice({ state, saved }: { state: PreferencesState; saved: string }) {
  if (state?.error) {
    return (
      <p role="alert" className="rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-[11px] font-medium text-[var(--danger)]">
        {state.error}
      </p>
    );
  }
  if (state?.ok) {
    return (
      <p className="rounded-lg border border-[#cfe6da] bg-[var(--success-soft)] px-3 py-2 text-[11px] font-medium text-[var(--success)]">
        {saved} ✓
      </p>
    );
  }
  return null;
}

export function PreferencesForm({
  labels,
  member,
  env,
}: {
  labels: Labels;
  member: {
    notifyTelegram: boolean | number;
    notifyInApp: boolean | number;
    notifyEmail: boolean | number;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    timezone: string;
    telegramChatId: string | null;
  };
  env: {
    botUsername: string | null;
    hasBotToken: boolean;
    telegramAllowed: boolean;
  };
}) {
  const [state, formAction, pending] = useActionState<PreferencesState, FormData>(
    updatePreferencesAction,
    undefined
  );

  const { botUsername, hasBotToken, telegramAllowed } = env;
  const telegramUsable = hasBotToken && telegramAllowed;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        formAction(new FormData(e.currentTarget));
      }}
      className="space-y-4 p-5"
    >
      <div className="space-y-4">
        <Channel
          name="notifyTelegram"
          Icon={Send}
          color="#0284c7"
          soft="#e0f2fe"
          title={labels.receiveTelegram}
          desc={member.telegramChatId ? labels.telegramLinked : telegramUsable && botUsername ? labels.linkTelegramHint.replace("{botName}", botUsername) : labels.botNotConfigured}
          badge={member.telegramChatId ? { text: labels.telegramLinked, ok: true } : { text: labels.telegramNotLinked, ok: false }}
          defaultChecked={Boolean(member.notifyTelegram)}
          disabled={pending || !telegramUsable}
        />
        <Channel
          name="notifyInApp"
          Icon={BellRing}
          color="#7c3aed"
          soft="#ede9fe"
          title={labels.receiveInApp}
          desc={labels.inAppNotificationsDesc}
          defaultChecked={Boolean(member.notifyInApp)}
          disabled={pending}
        />
        <Channel
          name="notifyEmail"
          Icon={Mail}
          color="#ea580c"
          soft="#ffedd5"
          title={labels.receiveEmail}
          desc={labels.emailNotificationsDesc}
          defaultChecked={Boolean(member.notifyEmail)}
          disabled={pending}
        />

        {/* Quiet hours: night-themed card */}
        <div className="overflow-hidden rounded-2xl shadow-sm" style={{ background: "linear-gradient(135deg,#312e81,#4c1d95)" }}>
          <div className="flex items-start gap-3 p-4 text-white">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><MoonStar className="h-5 w-5" style={{ color: "#fde68a" }} /></span>
            <div className="min-w-0">
              <p className="text-[15px] font-bold">{labels.quietHours}</p>
              <p className="text-sm text-white/80">{labels.quietHoursHint}</p>
            </div>
          </div>
          <div className="grid gap-3 rounded-t-2xl bg-[var(--surface-raised)] p-4 sm:grid-cols-2">
            {([["quietHoursStart", labels.quietHoursStart, "#fef3c7", "#92400e"], ["quietHoursEnd", labels.quietHoursEnd, "#e0e7ff", "#3730a3"]] as const).map(([key, label, bg, fg]) => (
              <div key={key} className="rounded-xl p-3" style={{ background: bg }}>
                <label htmlFor={key} className="mb-1.5 block text-sm font-semibold" style={{ color: fg }}>{label}</label>
                <QuietTime name={key} initial={member[key] ?? ""} disabled={pending} labels={labels} />
              </div>
            ))}
            <div className="rounded-xl bg-[var(--surface)] p-3 sm:col-span-2">
              <label htmlFor="timezone" className="mb-1.5 block text-sm font-semibold text-[var(--ink-muted)]">{labels.timezone}</label>
              <select
                id="timezone"
                name="timezone"
                defaultValue={member.timezone}
                disabled={pending}
                className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 text-base font-medium text-[var(--ink)] focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <Notice state={state} saved={labels.preferencesSaved} />

      <button
        type="submit"
        disabled={pending}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-white shadow-md transition active:scale-[0.99] disabled:opacity-60 sm:ms-auto sm:w-auto sm:px-8"
        style={{ background: "linear-gradient(90deg,#047857,#0d9488)" }}
      >
        <Save className="h-5 w-5" /> {pending ? labels.loading : labels.savePreferences}
      </button>
    </form>
  );
}

/** Admin-style analog clock picker, posting HH:mm through a hidden input. */
function QuietTime({ name, initial, disabled, labels }: { name: string; initial: string; disabled: boolean; labels: Labels }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <input type="hidden" id={name} name={name} value={value} />
      <AnalogTimePicker
        value={value}
        onChange={setValue}
        disabled={disabled}
        format="12h"
        labels={{
          selectTime: labels.selectTime,
          hour: labels.hour,
          minute: labels.minute,
          am: labels.am,
          pm: labels.pm,
          done: labels.done,
          cancel: labels.cancelPicker,
          saveTime: labels.saveTime,
        }}
      />
    </>
  );
}

/** One notification channel: coloured icon, title, description and an on/off switch. */
function Channel({ name, Icon, color, soft, title, desc, badge, defaultChecked, disabled }: {
  name: string;
  Icon: React.ComponentType<{ className?: string }>;
  color: string;
  soft: string;
  title: string;
  desc: string;
  badge?: { text: string; ok: boolean };
  defaultChecked: boolean;
  disabled: boolean;
}) {
  return (
    <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border border-[var(--border-subtle)] border-s-4 bg-[var(--surface-raised)] p-3.5 shadow-sm ${disabled ? "cursor-not-allowed opacity-70" : ""}`} style={{ borderInlineStartColor: color }}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: soft, color }}><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-bold text-[var(--ink)]">{title}</span>
          {badge && (
            <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={badge.ok ? { background: "#d1fae5", color: "#065f46" } : { background: "#f1f5f9", color: "#475569" }}>{badge.text}</span>
          )}
        </span>
        <span className="mt-0.5 block text-sm text-[var(--ink-muted)] [overflow-wrap:anywhere]">{desc}</span>
      </span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} disabled={disabled} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:start-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-emerald-500 peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-300" />
    </label>
  );
}
