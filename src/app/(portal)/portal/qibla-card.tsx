"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Compass, MapPin, X } from "lucide-react";
import { angleDiff, distanceKm, headingFromOrientation, qiblaBearing, smoothAngle, type OrientationLike } from "@/modules/qibla/math";

const TXT = {
  hi: { title: "क़िबला दिशा", start: "क़िबला खोजें", found: "क़िबला मिल गया ✓", turn: "फ़ोन को धीरे-धीरे घुमाइए", far: "काबा से दूरी", deg: "क़िबला", loc: "आपकी लोकेशन", noLoc: "लोकेशन की इजाज़त दीजिए", noSensor: "इस फ़ोन में कम्पास सेंसर नहीं मिला", flat: "फ़ोन को सीधा (ज़मीन के समानांतर) रखें", locating: "लोकेशन ढूँढ रहे हैं…", haram: "मस्जिद अल हरम", close: "बंद करें", calib: "दिशा ग़लत लगे तो फ़ोन को हवा में 8 की तरह घुमाइए" },
  ur: { title: "قبلہ سمت", start: "قبلہ تلاش کریں", found: "قبلہ مل گیا ✓", turn: "فون کو آہستہ آہستہ گھمائیں", far: "کعبہ سے فاصلہ", deg: "قبلہ", loc: "آپ کا مقام", noLoc: "مقام کی اجازت دیں", noSensor: "اس فون میں کمپاس سینسر نہیں ملا", flat: "فون کو سیدھا (زمین کے متوازی) رکھیں", locating: "مقام تلاش ہو رہا ہے…", haram: "مسجد الحرام", close: "بند کریں", calib: "سمت غلط لگے تو فون کو ہوا میں 8 کی شکل میں گھمائیں" },
  en: { title: "Qibla direction", start: "Find Qibla", found: "Facing the Qibla ✓", turn: "Slowly turn your phone", far: "Distance to Kaaba", deg: "Qibla", loc: "Your location", noLoc: "Please allow location access", noSensor: "No compass sensor found on this phone", flat: "Hold the phone flat", locating: "Finding your location…", haram: "Masjid al-Haram", close: "Close", calib: "If the direction looks wrong, move the phone in a figure 8" },
};

const POS_KEY = "qibla:lastPos";
const ALIGN_DEG = 5; // green + vibrate within ±5°
const RELEASE_DEG = 12; // must turn away this far before it vibrates again

const noopSubscribe = () => () => {};
const isTouchDevice = () => "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;

type Pos = { lat: number; lng: number };

function readCachedPos(): Pos | null {
  try {
    const v = JSON.parse(localStorage.getItem(POS_KEY) || "null");
    return v && typeof v.lat === "number" && typeof v.lng === "number" ? v : null;
  } catch { return null; }
}
function screenAngle() {
  const s = typeof screen !== "undefined" ? (screen as Screen & { orientation?: { angle?: number } }).orientation : undefined;
  if (s && typeof s.angle === "number") return s.angle;
  const legacy = (window as unknown as { orientation?: number }).orientation; // old Android / iOS
  return typeof legacy === "number" ? legacy : 0;
}

/**
 * Phone-only Qibla compass. Tapping "Find Qibla" opens the compass full screen.
 * Works offline: the direction is computed on the phone; no network calls or heavy assets.
 */
export function QiblaCard({ locale }: { locale: string }) {
  const tx = TXT[(locale as keyof typeof TXT)] ?? TXT.hi;
  // Phones only (touch screens). False during server render, so no hydration mismatch.
  const supported = useSyncExternalStore(noopSubscribe, isTouchDevice, () => false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null); // location problem
  const [sensorError, setSensorError] = useState(false); // no compass reading yet
  const smooth = useRef<number | null>(null);
  const gotAbsolute = useRef(false);
  const allowRelative = useRef(false);
  const posRef = useRef<Pos | null>(null);
  const buzzed = useRef(false);
  const pushedHistory = useRef(false);

  const savePos = useCallback((p: Pos) => {
    posRef.current = p;
    setPos(p);
    try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  }, []);

  const onOrient = useCallback((e: Event) => {
    const ev = e as unknown as OrientationLike;
    // Chrome fires one empty (alpha=null) absolute event on phones without a magnetometer: that does not count.
    if ((e.type === "deviceorientationabsolute" || ev.absolute) && ev.alpha != null) gotAbsolute.current = true;
    // When absolute events are arriving, ignore the relative ones.
    if (gotAbsolute.current && e.type === "deviceorientation" && !ev.absolute && ev.webkitCompassHeading == null) return;
    const h = headingFromOrientation(ev, screenAngle(), allowRelative.current);
    if (h == null) return;
    smooth.current = smoothAngle(smooth.current, h, 0.3);
    setHeading(smooth.current);
  }, []);

  // Sensors run only while the compass is open.
  useEffect(() => {
    if (!open) return;
    smooth.current = null;
    gotAbsolute.current = false;
    allowRelative.current = false;
    const hasAbsEvent = "ondeviceorientationabsolute" in window;
    if (hasAbsEvent) window.addEventListener("deviceorientationabsolute", onOrient, true);
    window.addEventListener("deviceorientation", onOrient, true);
    // Old Android browsers have no absolute event: after a moment accept plain alpha (north-based on most of them).
    const rel = setTimeout(() => { if (!gotAbsolute.current) allowRelative.current = true; }, hasAbsEvent ? 1500 : 300);
    const t = setTimeout(() => { if (smooth.current == null) setSensorError(true); }, 5000);
    return () => {
      if (hasAbsEvent) window.removeEventListener("deviceorientationabsolute", onOrient, true);
      window.removeEventListener("deviceorientation", onOrient, true);
      clearTimeout(rel);
      clearTimeout(t);
    };
  }, [open, onOrient]);

  // Lock page scroll behind the full-screen compass; Android back button closes it.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onPop = () => { pushedHistory.current = false; setOpen(false); };
    window.addEventListener("popstate", onPop);
    return () => { document.body.style.overflow = prev; window.removeEventListener("popstate", onPop); };
  }, [open]);

  const qibla = pos ? qiblaBearing(pos.lat, pos.lng) : null;
  const diff = qibla != null && heading != null ? angleDiff(qibla, heading) : null;
  const aligned = diff != null && diff <= ALIGN_DEG;

  // Vibrate once each time the Qibla is found (Android; iOS has no vibration API, so it just turns green).
  useEffect(() => {
    if (diff == null) return;
    if (diff <= ALIGN_DEG && !buzzed.current) {
      buzzed.current = true;
      try { if (typeof navigator.vibrate === "function") navigator.vibrate([150, 80, 150]); } catch { /* ignore */ }
    } else if (diff > RELEASE_DEG) buzzed.current = false;
  }, [diff]);

  async function start() {
    setError(null);
    setSensorError(false);
    buzzed.current = false;
    // iOS 13+ needs an explicit permission tap (must run inside the click).
    const DOE = (typeof DeviceOrientationEvent !== "undefined" ? DeviceOrientationEvent : undefined) as unknown as { requestPermission?: () => Promise<string> } | undefined;
    if (DOE && typeof DOE.requestPermission === "function") {
      try { if ((await DOE.requestPermission()) !== "granted") setSensorError(true); } catch { setSensorError(true); }
    }

    // Show the needle at once from the last known location, then refresh it.
    const cached = posRef.current ?? readCachedPos();
    if (cached) { posRef.current = cached; setPos(cached); }
    if (!navigator.geolocation) { if (!cached) setError(tx.noLoc); }
    else {
      const fail = () => { if (!posRef.current) setError(tx.noLoc); };
      const ok = (p: GeolocationPosition) => savePos({ lat: p.coords.latitude, lng: p.coords.longitude });
      // 1) quick, coarse fix (cell/wifi or a recent cached fix): fine for Qibla, works on slow internet.
      navigator.geolocation.getCurrentPosition(ok, () => {}, { enableHighAccuracy: false, maximumAge: 30 * 60 * 1000, timeout: 8000 });
      // 2) GPS fix to refine (needs no internet).
      navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    }

    try { history.pushState({ qibla: 1 }, ""); pushedHistory.current = true; } catch { /* ignore */ }
    setOpen(true);
  }

  function close() {
    setOpen(false);
    if (pushedHistory.current) { pushedHistory.current = false; try { history.back(); } catch { /* ignore */ } }
  }

  if (!supported) return null;

  const dialRot = heading != null ? -heading : 0;
  const bg = aligned ? "linear-gradient(160deg,#15803d,#22c55e)" : "linear-gradient(160deg,#0f766e,#155e75)";
  // A compass reading always wins over an earlier "no sensor" guess.
  const message = error ?? (aligned ? tx.found : qibla == null ? tx.locating : heading == null ? (sensorError ? tx.noSensor : tx.flat) : tx.turn);
  const soft = "rgba(255,255,255,0.15)";

  return (
    <>
      <section
        className="overflow-hidden rounded-2xl p-4 text-white shadow-md lg:hidden"
        style={{ background: "linear-gradient(135deg,#0f766e,#155e75)", color: "#fff" }}
      >
        <p className="flex items-center gap-2 text-base font-bold"><Compass className="h-5 w-5" /> {tx.title}</p>
        <button type="button" onClick={start} className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-bold" style={{ background: "#fff", color: "#0f766e" }}>
          <Compass className="h-5 w-5" /> {tx.start}
        </button>
      </section>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tx.title}
          className="qibla-overlay"
          style={{ position: "fixed", top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, background: bg, color: "#fff", display: "flex", flexDirection: "column", overflowY: "auto", WebkitTransition: "background 400ms", transition: "background 400ms", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px" }}>
            <p className="flex items-center gap-2 text-lg font-bold"><Compass className="h-5 w-5" /> {tx.title}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {qibla != null && <span className="num text-sm font-semibold" style={{ background: "rgba(255,255,255,0.2)", borderRadius: 999, padding: "4px 12px" }}>{tx.deg} {Math.round(qibla)}°</span>}
              <button type="button" onClick={close} aria-label={tx.close} title={tx.close}
                style={{ width: 44, height: 44, borderRadius: 999, background: "rgba(255,255,255,0.22)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,0.4)" }}>
                <X className="h-6 w-6" />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 16px 16px" }}>
            {/* Kaaba marker fixed at the top: turn until the yellow needle points up to it */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <KaabaIcon />
              <p className="text-base font-bold" style={{ marginTop: 2 }}>{tx.haram}</p>
            </div>
            <div style={{ position: "relative", width: "100%", maxWidth: 380, marginTop: 6 }}>
              <svg viewBox="0 0 200 200" style={{ display: "block", width: "100%", height: "auto" }}>
                <circle cx="100" cy="100" r="96" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.5)" strokeWidth="2" />
                <g transform={`rotate(${dialRot.toFixed(1)} 100 100)`}>
                  {Array.from({ length: 72 }).map((_, i) => (
                    <line key={i} x1="100" y1="8" x2="100" y2={i % 18 === 0 ? 22 : i % 6 === 0 ? 17 : 13} stroke="white" strokeOpacity={i % 6 === 0 ? 0.9 : 0.45} strokeWidth={i % 18 === 0 ? 3 : 1.5} transform={`rotate(${i * 5} 100 100)`} />
                  ))}
                  {(["N", "E", "S", "W"] as const).map((d, i) => (
                    <text key={d} x="100" y="40" textAnchor="middle" fontSize="15" fontWeight="700" fill={d === "N" ? "#fca5a5" : "white"} transform={`rotate(${i * 90} 100 100)`}>{d}</text>
                  ))}
                  {/* Yellow Qibla needle: drawn from the first frame (faint until the location is known). */}
                  <g transform={`rotate(${(qibla ?? 0).toFixed(1)} 100 100)`} opacity={qibla == null ? 0.35 : 1} data-testid="qibla-needle">
                    <path d="M100 30 L110 100 L100 92 L90 100 Z" fill="#fde047" stroke="#713f12" strokeWidth="1.5" />
                    <circle cx="100" cy="26" r="5" fill="#fde047" />
                  </g>
                </g>
                <circle cx="100" cy="100" r="7" fill="white" />
                <path d="M100 2 L106 12 L94 12 Z" fill="white" />
              </svg>
            </div>
            <p className="text-center text-xl font-bold" style={{ marginTop: 12 }} aria-live="polite">{message}</p>
            {!error && heading != null && !aligned && <p className="text-center text-xs" style={{ marginTop: 4, opacity: 0.8 }}>{tx.calib}</p>}
            {pos && (
              <div style={{ display: "flex", gap: 8, width: "100%", maxWidth: 380, marginTop: 14, textAlign: "center" }}>
                <div style={{ flex: 1, background: soft, borderRadius: 12, padding: "8px 0" }}>
                  <p className="flex items-center justify-center gap-1 text-[12px]" style={{ opacity: 0.85 }}><MapPin className="h-3.5 w-3.5" /> {tx.loc}</p>
                  <p className="num text-sm font-bold">{pos.lat.toFixed(2)}, {pos.lng.toFixed(2)}</p>
                </div>
                <div style={{ flex: 1, background: soft, borderRadius: 12, padding: "8px 0" }}>
                  <p className="text-[12px]" style={{ opacity: 0.85 }}>{tx.far}</p>
                  <p className="num text-sm font-bold">{distanceKm(pos.lat, pos.lng).toLocaleString("en-IN")} km</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Simple original Kaaba glyph. */
function KaabaIcon() {
  return (
    <svg width="52" height="52" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M8 14 L20 9 L32 14 L32 31 L20 35 L8 31 Z" fill="#111827" stroke="white" strokeWidth="1.5" />
      <path d="M8 18 L20 13.5 L32 18" fill="none" stroke="#facc15" strokeWidth="2.5" />
      <path d="M17 35 L17 27 L23 27 L23 35" fill="#facc15" opacity="0.8" />
    </svg>
  );
}
