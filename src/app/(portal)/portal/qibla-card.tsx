"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Compass, MapPin } from "lucide-react";

const KAABA = { lat: 21.4225, lng: 39.8262 };

const TXT = {
  hi: { title: "क़िबला दिशा", start: "क़िबला खोजें", found: "क़िबला मिल गया ✓", turn: "फ़ोन को धीरे-धीरे घुमाइए", far: "काबा से दूरी", deg: "क़िबला", loc: "आपकी लोकेशन", noLoc: "लोकेशन की इजाज़त दीजिए", noSensor: "इस फ़ोन में कम्पास सेंसर नहीं मिला", flat: "फ़ोन को सीधा (ज़मीन के समानांतर) रखें" },
  ur: { title: "قبلہ سمت", start: "قبلہ تلاش کریں", found: "قبلہ مل گیا ✓", turn: "فون کو آہستہ آہستہ گھمائیں", far: "کعبہ سے فاصلہ", deg: "قبلہ", loc: "آپ کا مقام", noLoc: "مقام کی اجازت دیں", noSensor: "اس فون میں کمپاس سینسر نہیں ملا", flat: "فون کو سیدھا (زمین کے متوازی) رکھیں" },
  en: { title: "Qibla direction", start: "Find Qibla", found: "Facing the Qibla ✓", turn: "Slowly turn your phone", far: "Distance to Kaaba", deg: "Qibla", loc: "Your location", noLoc: "Please allow location access", noSensor: "No compass sensor found on this phone", flat: "Hold the phone flat" },
};

const rad = (d: number) => (d * Math.PI) / 180;
function bearing(lat: number, lng: number) {
  const y = Math.sin(rad(KAABA.lng - lng));
  const x = Math.cos(rad(lat)) * Math.tan(rad(KAABA.lat)) - Math.sin(rad(lat)) * Math.cos(rad(KAABA.lng - lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
function distanceKm(lat: number, lng: number) {
  const a = Math.sin(rad(KAABA.lat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(rad(KAABA.lng - lng) / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

type OrientEvt = DeviceOrientationEvent & { webkitCompassHeading?: number };

/** Phone-only Qibla compass. The card turns green when the phone faces the Qibla (±5°). */
export function QiblaCard({ locale }: { locale: string }) {
  const tx = TXT[(locale as keyof typeof TXT)] ?? TXT.hi;
  const [supported, setSupported] = useState(false);
  const [started, setStarted] = useState(false);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const smooth = useRef<number | null>(null);

  useEffect(() => {
    const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    setSupported(touch && "DeviceOrientationEvent" in window);
  }, []);

  const onOrient = useCallback((e: Event) => {
    const ev = e as OrientEvt;
    let h: number | null = null;
    if (typeof ev.webkitCompassHeading === "number") h = ev.webkitCompassHeading; // iOS
    else if (ev.absolute && ev.alpha != null) h = 360 - ev.alpha; // Android
    if (h == null) return;
    // Light smoothing so the dial does not jitter.
    const prev = smooth.current;
    if (prev == null) smooth.current = h;
    else { const d = ((h - prev + 540) % 360) - 180; smooth.current = (prev + d * 0.25 + 360) % 360; }
    setHeading(smooth.current);
  }, []);

  useEffect(() => {
    if (!started) return;
    window.addEventListener("deviceorientationabsolute", onOrient, true);
    window.addEventListener("deviceorientation", onOrient, true);
    const t = setTimeout(() => { if (smooth.current == null) setError(tx.noSensor); }, 4000);
    return () => {
      window.removeEventListener("deviceorientationabsolute", onOrient, true);
      window.removeEventListener("deviceorientation", onOrient, true);
      clearTimeout(t);
    };
  }, [started, onOrient, tx.noSensor]);

  async function start() {
    setError(null);
    // iOS needs an explicit permission tap.
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === "function") {
      try { if ((await DOE.requestPermission()) !== "granted") { setError(tx.noSensor); return; } } catch { setError(tx.noSensor); return; }
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setError(tx.noLoc),
      { enableHighAccuracy: true, timeout: 15000 },
    );
    setStarted(true);
  }

  if (!supported) return null;

  const qibla = pos ? bearing(pos.lat, pos.lng) : null;
  const diff = qibla != null && heading != null ? Math.abs(((qibla - heading + 540) % 360) - 180) : null;
  const aligned = diff != null && diff <= 5;
  const dialRot = heading != null ? -heading : 0;

  return (
    <section
      className="overflow-hidden rounded-2xl p-4 text-white shadow-md transition-colors duration-500 lg:hidden"
      style={{ background: aligned ? "linear-gradient(135deg,#15803d,#22c55e)" : "linear-gradient(135deg,#0f766e,#155e75)" }}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-base font-bold"><Compass className="h-5 w-5" /> {tx.title}</p>
        {qibla != null && <span className="num rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">{tx.deg} {Math.round(qibla)}°</span>}
      </div>

      {!started ? (
        <button type="button" onClick={start} className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-base font-bold" style={{ color: "#0f766e" }}>
          <Compass className="h-5 w-5" /> {tx.start}
        </button>
      ) : (
        <>
          {/* Kaaba marker fixed at the top: turn until the green arrow points to it */}
          <div className="mt-3 flex justify-center"><KaabaIcon /></div>
          <div className="relative mx-auto mt-1 aspect-square w-full max-w-[260px]">
            <svg viewBox="0 0 200 200" className="h-full w-full">
              <circle cx="100" cy="100" r="96" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.5)" strokeWidth="2" />
              <g style={{ transform: `rotate(${dialRot}deg)`, transformOrigin: "100px 100px", transition: "transform 120ms linear" }}>
                {Array.from({ length: 72 }).map((_, i) => (
                  <line key={i} x1="100" y1="8" x2="100" y2={i % 18 === 0 ? 22 : i % 6 === 0 ? 17 : 13} stroke="white" strokeOpacity={i % 6 === 0 ? 0.9 : 0.45} strokeWidth={i % 18 === 0 ? 3 : 1.5} transform={`rotate(${i * 5} 100 100)`} />
                ))}
                {(["N", "E", "S", "W"] as const).map((d, i) => (
                  <text key={d} x="100" y="40" textAnchor="middle" fontSize="15" fontWeight="700" fill={d === "N" ? "#fca5a5" : "white"} transform={`rotate(${i * 90} 100 100)`}>{d}</text>
                ))}
                {qibla != null && (
                  <g transform={`rotate(${qibla} 100 100)`}>
                    <path d="M100 30 L110 100 L100 92 L90 100 Z" fill="#fde047" stroke="#713f12" strokeWidth="1.5" />
                    <circle cx="100" cy="26" r="5" fill="#fde047" />
                  </g>
                )}
              </g>
              <circle cx="100" cy="100" r="7" fill="white" />
              <path d="M100 2 L106 12 L94 12 Z" fill="white" />
            </svg>
          </div>
          <p className="mt-2 text-center text-lg font-bold">{error ?? (aligned ? tx.found : heading == null ? tx.flat : tx.turn)}</p>
          {pos && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-white/15 py-2">
                <p className="flex items-center justify-center gap-1 text-[12px] text-white/85"><MapPin className="h-3.5 w-3.5" /> {tx.loc}</p>
                <p className="num text-sm font-bold">{pos.lat.toFixed(2)}, {pos.lng.toFixed(2)}</p>
              </div>
              <div className="rounded-xl bg-white/15 py-2">
                <p className="text-[12px] text-white/85">{tx.far}</p>
                <p className="num text-sm font-bold">{distanceKm(pos.lat, pos.lng).toLocaleString("en-IN")} km</p>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Simple original Kaaba glyph. */
function KaabaIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M8 14 L20 9 L32 14 L32 31 L20 35 L8 31 Z" fill="#111827" stroke="white" strokeWidth="1.5" />
      <path d="M8 18 L20 13.5 L32 18" fill="none" stroke="#facc15" strokeWidth="2.5" />
      <path d="M17 35 L17 27 L23 27 L23 35" fill="#facc15" opacity="0.8" />
    </svg>
  );
}
