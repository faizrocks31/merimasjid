"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { X, Check, ChevronDown, ChevronUp, Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";
import { BottomSheet } from "@/components/ui";

interface TimePickerLabels {
  selectTime: string;
  hour: string;
  minute: string;
  am: string;
  pm: string;
  done: string;
  cancel: string;
  saveTime: string;
}

interface AnalogTimePickerProps {
  value: string; // HH:mm 24-hour format
  onChange: (value: string) => void;
  label?: string;
  /** Short line under the title in the dialog (e.g. when the prayer happens). */
  hint?: string;
  /** Icon shown above the title in the dialog. */
  icon?: React.ReactNode;
  disabled?: boolean;
  format?: "12h" | "24h";
  error?: string;
  labels: TimePickerLabels;
}

function parseTime24(time24: string): { hour: number; minute: number } | null {
  if (!time24) return null;
  const parts = time24.split(":");
  if (parts.length !== 2) return null;
  const hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1], 10);
  if (isNaN(hour) || isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function formatTime24(hour: number, minute: number): string {
  return `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
}

function hour24To12(hour24: number): { hour12: number; ampm: "AM" | "PM" } {
  if (hour24 === 0) return { hour12: 12, ampm: "AM" };
  if (hour24 === 12) return { hour12: 12, ampm: "PM" };
  if (hour24 > 12) return { hour12: hour24 - 12, ampm: "PM" };
  return { hour12: hour24, ampm: "AM" };
}

function hour12To24(hour12: number, ampm: "AM" | "PM"): number {
  if (hour12 === 12) return ampm === "AM" ? 0 : 12;
  return ampm === "PM" ? hour12 + 12 : hour12;
}

/** Label radius in the dial's SVG units (face radius is 108). */
const DIAL_RADIUS = 84;

/** Unit vector for a clock angle in degrees (0 = 12 o'clock, clockwise). */
function unitPosition(deg: number): { x: number; y: number } {
  const angle = (deg - 90) * (Math.PI / 180);
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function AnalogTimePicker({
  value,
  onChange,
  label,
  hint,
  icon,
  disabled = false,
  format = "12h",
  error,
  labels,
}: AnalogTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"hour" | "minute">("hour");
  const [tempHour, setTempHour] = useState<number | null>(null);
  const [tempMinute, setTempMinute] = useState<number | null>(null);
  const [tempAmpm, setTempAmpm] = useState<"AM" | "PM">("AM");
  const [isMobile, setIsMobile] = useState(false);

  // Initialize from value prop
  useEffect(() => {
    const parsed = parseTime24(value);
    if (parsed) {
      const { hour12, ampm } = hour24To12(parsed.hour);
      setTempHour(hour12);
      setTempMinute(parsed.minute);
      setTempAmpm(ampm);
    } else {
      setTempHour(null);
      setTempMinute(null);
      setTempAmpm("AM");
    }
    setMode("hour");
  }, [value]);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const handleConfirm = useCallback(() => {
    if (tempHour === null || tempMinute === null) return;
    const hour24 = hour12To24(tempHour, tempAmpm);
    const time24 = formatTime24(hour24, tempMinute);
    onChange(time24);
    setIsOpen(false);
  }, [tempHour, tempMinute, tempAmpm, onChange]);

  const handleCancel = useCallback(() => {
    const parsed = parseTime24(value);
    if (parsed) {
      const { hour12, ampm } = hour24To12(parsed.hour);
      setTempHour(hour12);
      setTempMinute(parsed.minute);
      setTempAmpm(ampm);
    }
    setMode("hour");
    setIsOpen(false);
  }, [value]);

  // Dial input: read the angle of the pointer from the dial centre.
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean }>({ active: false, moved: false });

  const angleFromPointer = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    return deg;
  }, []);

  const applyAngle = useCallback(
    (deg: number, snapMinute: boolean) => {
      if (mode === "hour") {
        const h = Math.round(deg / 30) % 12;
        setTempHour(h === 0 ? 12 : h);
      } else {
        const step = snapMinute ? 5 : 1;
        setTempMinute((Math.round(deg / (6 * step)) * step) % 60);
      }
    },
    [mode],
  );

  const handleDialPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (disabled) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { active: true, moved: false };
      const deg = angleFromPointer(e);
      // A plain tap on the minute dial snaps to the nearest 5; dragging gives exact minutes.
      if (deg !== null) applyAngle(deg, true);
    },
    [disabled, angleFromPointer, applyAngle],
  );

  const handleDialPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!dragRef.current.active) return;
      dragRef.current.moved = true;
      const deg = angleFromPointer(e);
      if (deg !== null) applyAngle(deg, false);
    },
    [angleFromPointer, applyAngle],
  );

  const handleDialPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!dragRef.current.active) return;
      const { moved } = dragRef.current;
      dragRef.current = { active: false, moved: false };
      const deg = angleFromPointer(e);
      if (deg !== null) applyAngle(deg, !moved);
      if (mode === "hour") setMode("minute");
    },
    [angleFromPointer, applyAngle, mode],
  );

  const handleDialPointerCancel = useCallback(() => {
    dragRef.current = { active: false, moved: false };
  }, []);

  const selectedPos = useMemo(() => {
    if (mode === "hour") return tempHour === null ? null : unitPosition(tempHour * 30);
    return tempMinute === null ? null : unitPosition(tempMinute * 6);
  }, [mode, tempHour, tempMinute]);

  // Typed input: while a box is focused we show exactly what the user typed (a "draft"),
  // so "1" isn't re-padded to "01" (which used to block typing 10/11/12 or 45).
  // The dial updates live as soon as the draft is a valid number; on blur the box is re-padded.
  const minuteInputRef = useRef<HTMLInputElement>(null);
  const [hourDraft, setHourDraft] = useState<string | null>(null);
  const [minuteDraft, setMinuteDraft] = useState<string | null>(null);

  const handleHourInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 2);
    setHourDraft(val);
    setMode("hour");
    if (!val) return;
    const hour = parseInt(val, 10);
    if (hour >= 1 && hour <= 12) setTempHour(hour);
    // Hour is complete (two digits, or a single digit 2-9): jump to the minute box.
    if ((val.length === 2 || hour >= 2) && hour >= 1 && hour <= 12) {
      setMode("minute");
      minuteInputRef.current?.focus();
    }
  }, []);

  const handleMinuteInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 2);
    setMinuteDraft(val);
    setMode("minute");
    if (!val) return;
    const minute = parseInt(val, 10);
    if (minute >= 0 && minute <= 59) setTempMinute(minute);
  }, []);

  const selectAllOnFocus = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    e.target.select();
  }, []);

  const handleAmpmChange = useCallback((ampm: "AM" | "PM") => {
    setTempAmpm(ampm);
  }, []);

  const displayValue = useMemo(() => {
    if (!value) return "";
    const parsed = parseTime24(value);
    if (!parsed) return "";
    if (format === "24h") {
      return formatTime24(parsed.hour, parsed.minute);
    }
    const { hour12, ampm } = hour24To12(parsed.hour);
    return `${hour12.toString().padStart(2, "0")}:${parsed.minute.toString().padStart(2, "0")} ${ampm}`;
  }, [value, format]);

  // Clean, well-spaced UI without overlaps
  const content = (
    <div className="flex flex-col gap-4 w-full max-w-[320px] mx-auto py-2">
      {/* 1. Time Input Section & AM/PM Selector in clean horizontal bar */}
      <div className="flex items-center justify-center gap-2 bg-[var(--surface)] p-2 rounded-xl border border-[var(--border-subtle)]">
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          placeholder="HH"
          value={hourDraft ?? (tempHour?.toString().padStart(2, "0") || "")}
          onChange={handleHourInputChange}
          onFocus={(e) => {
            setMode("hour");
            setHourDraft(null);
            selectAllOnFocus(e);
          }}
          onBlur={() => setHourDraft(null)}
          disabled={disabled}
          className={cn(
            "w-12 h-10 text-center text-base font-mono font-bold rounded-lg border bg-white transition-all shadow-sm",
            mode === "hour"
              ? "border-[var(--brand)] ring-2 ring-[var(--brand-soft)] text-[var(--brand)]"
              : "border-[var(--border-subtle)] text-[var(--ink)]",
          )}
          aria-label={labels.hour}
        />
        <span className="text-lg font-bold text-[var(--ink)]">:</span>
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          placeholder="MM"
          ref={minuteInputRef}
          value={minuteDraft ?? (tempMinute?.toString().padStart(2, "0") || "")}
          onChange={handleMinuteInputChange}
          onFocus={(e) => {
            setMode("minute");
            setMinuteDraft(null);
            selectAllOnFocus(e);
          }}
          onBlur={() => setMinuteDraft(null)}
          disabled={disabled}
          className={cn(
            "w-12 h-10 text-center text-base font-mono font-bold rounded-lg border bg-white transition-all shadow-sm",
            mode === "minute"
              ? "border-[var(--brand)] ring-2 ring-[var(--brand-soft)] text-[var(--brand)]"
              : "border-[var(--border-subtle)] text-[var(--ink)]",
          )}
          aria-label={labels.minute}
        />
        <div className="flex bg-white rounded-lg border-2 border-[var(--border-subtle)] p-0.5 ml-2 shadow-sm" role="group" aria-label="AM/PM">
          <button
            type="button"
            onClick={() => handleAmpmChange("AM")}
            disabled={disabled}
            className={cn(
              "px-4 h-10 rounded-md text-base font-bold transition-all",
              tempAmpm === "AM"
                ? "bg-[var(--brand)] text-white shadow-lg"
                : "bg-white text-black border-2 border-[var(--brand)] hover:bg-[var(--brand-soft)] hover:shadow",
            )}
            aria-pressed={tempAmpm === "AM"}
          >
            {labels.am}
          </button>
          <button
            type="button"
            onClick={() => handleAmpmChange("PM")}
            disabled={disabled}
            className={cn(
              "px-4 h-10 rounded-md text-base font-bold transition-all",
              tempAmpm === "PM"
                ? "bg-[var(--brand)] text-white shadow-lg"
                : "bg-white text-black border-2 border-[var(--brand)] hover:bg-[var(--brand-soft)] hover:shadow",
            )}
            aria-pressed={tempAmpm === "PM"}
          >
            {labels.pm}
          </button>
        </div>
      </div>

      {/* 2. Mode Selector Tabs (Hour / Minute) */}
      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={() => setMode("hour")}
          disabled={disabled}
          className={cn(
            "px-4 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all",
            mode === "hour"
              ? "bg-[var(--brand)] text-white shadow"
              : "bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--border-subtle)]",
          )}
        >
          {labels.hour}
        </button>
        <button
          type="button"
          onClick={() => setMode("minute")}
          disabled={disabled}
          className={cn(
            "px-4 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all",
            mode === "minute"
              ? "bg-[var(--brand)] text-white shadow"
              : "bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--border-subtle)]",
          )}
        >
          {labels.minute}
        </button>
      </div>

      {/* 3. Clock Dial: one pointer handler picks the value from the angle (tap or drag) */}
      <div className="relative mx-auto w-full max-w-[260px] aspect-square">
        <svg
          ref={svgRef}
          viewBox="-120 -120 240 240"
          className={cn("w-full h-full drop-shadow-sm select-none", disabled ? "cursor-not-allowed" : "cursor-pointer")}
          style={{ touchAction: "none" }}
          role="img"
          aria-label="Analog clock for time selection"
          onPointerDown={handleDialPointerDown}
          onPointerMove={handleDialPointerMove}
          onPointerUp={handleDialPointerUp}
          onPointerCancel={handleDialPointerCancel}
        >
          {/* Clock face background */}
          <circle cx="0" cy="0" r="114" fill="var(--surface)" stroke="var(--border-subtle)" strokeWidth="2" />
          <circle cx="0" cy="0" r="108" fill="var(--surface-card)" />

          {/* Hand + selection bubble (drawn under the numbers so labels stay readable) */}
          {selectedPos && (
            <>
              <line
                x1={0}
                y1={0}
                x2={selectedPos.x * DIAL_RADIUS}
                y2={selectedPos.y * DIAL_RADIUS}
                stroke="var(--brand)"
                strokeWidth={mode === "hour" ? 3 : 2}
                strokeLinecap="round"
              />
              {/* In-between minutes (e.g. 42) get a small marker so it doesn't hide the 40/45 labels */}
              <circle
                cx={selectedPos.x * DIAL_RADIUS}
                cy={selectedPos.y * DIAL_RADIUS}
                r={mode === "minute" && tempMinute !== null && tempMinute % 5 !== 0 ? 7 : 18}
                fill="var(--brand)"
              />
            </>
          )}

          {/* Center pivot */}
          <circle cx="0" cy="0" r="5" fill="var(--brand)" />

          {/* Numbers */}
          {mode === "hour"
            ? Array.from({ length: 12 }, (_, i) => i + 1).map((h) => {
                const pos = unitPosition(h * 30);
                const isSelected = tempHour === h;
                return (
                  <text
                    key={h}
                    x={pos.x * DIAL_RADIUS}
                    y={pos.y * DIAL_RADIUS + 1}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="16"
                    fontWeight={isSelected ? "bold" : "600"}
                    fill={isSelected ? "white" : "var(--ink)"}
                    pointerEvents="none"
                  >
                    {h}
                  </text>
                );
              })
            : Array.from({ length: 12 }, (_, i) => i * 5).map((m) => {
                const pos = unitPosition(m * 6);
                const isSelected = tempMinute === m;
                return (
                  <text
                    key={m}
                    x={pos.x * DIAL_RADIUS}
                    y={pos.y * DIAL_RADIUS + 1}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="14"
                    fontWeight={isSelected ? "bold" : "500"}
                    fill={isSelected ? "white" : "var(--ink)"}
                    pointerEvents="none"
                  >
                    {m.toString().padStart(2, "0")}
                  </text>
                );
              })}
        </svg>
      </div>

      {/* 4. Actions Footer - Distinct [Cancel] [Save Time] Buttons */}
      <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
        <Button type="button" variant="ghost" size="sm" onClick={handleCancel} disabled={disabled}>
          {labels.cancel}
        </Button>
        <Button type="button" size="sm" onClick={handleConfirm} disabled={disabled || tempHour === null || tempMinute === null}>
          {labels.saveTime}
        </Button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <>
        <div className="relative">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={cn("w-full justify-start gap-2", error && "border-[var(--danger)]")}
            onClick={() => !disabled && setIsOpen(true)}
            disabled={disabled}
            aria-haspopup="dialog"
            aria-label={label || labels.selectTime}
          >
            <Clock className="h-4 w-4" />
            <span className="flex-1 text-left">{displayValue || labels.selectTime}</span>
            <ChevronDown className="h-4 w-4" />
          </Button>
          {error && <p className="mt-1 text-[11px] text-[var(--danger)]" role="alert">{error}</p>}
        </div>
        <BottomSheet
          open={isOpen}
          onClose={handleCancel}
          // With an icon the big centred heading below replaces the sheet title.
          title={icon ? "" : label || labels.selectTime}
          className="max-h-[90vh]"
        >
          {icon ? (
            <div className="mb-3 flex flex-col items-center gap-1 text-center">
              {icon}
              <p className="text-2xl font-bold leading-tight text-[var(--ink)]">{label || labels.selectTime}</p>
              {hint ? <p className="text-xs text-[var(--ink-muted)]">{hint}</p> : null}
            </div>
          ) : null}
          {content}
        </BottomSheet>
      </>
    );
  }

  // Desktop: Modal
  return (
    <>
      <div className="relative">
        <Button
          type="button"
          variant="secondary"
          size="sm"
            className={cn("w-full justify-start gap-2", error && "border-[var(--danger)]")}
          onClick={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={label || labels.selectTime}
        >
          <Clock className="h-4 w-4" />
          <span className="flex-1 text-left">{displayValue || labels.selectTime}</span>
          <ChevronDown className="h-4 w-4" />
        </Button>
        {error && <p className="mt-1 text-[11px] text-[var(--danger)]" role="alert">{error}</p>}
      </div>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="time-picker-title"
        >
          <div
            className="absolute inset-0 bg-black/50 transition-opacity"
            onClick={handleCancel}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-[var(--surface-card)] shadow-2xl border border-[var(--border-subtle)] p-5 animate-fade-in">
            <div className="relative flex flex-col items-center gap-1 px-8 pb-3 border-b border-[var(--border-subtle)] mb-3 text-center">
              {icon ? <div className="mb-1">{icon}</div> : null}
              <h3 id="time-picker-title" className="font-bold text-2xl leading-tight text-[var(--ink)]">
                {label || labels.selectTime}
              </h3>
              {hint ? <p className="text-xs text-[var(--ink-muted)]">{hint}</p> : null}
              <button
                type="button"
                onClick={handleCancel}
                className="absolute end-0 top-0 p-1 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface)]"
                aria-label={labels.cancel}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {content}
          </div>
        </div>
      )}
    </>
  );
}