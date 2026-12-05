/**
 * Qibla maths. Pure functions, no network: works fully offline on the phone.
 */
export const KAABA = { lat: 21.4225, lng: 39.8262 };

const rad = (d: number) => (d * Math.PI) / 180;
const norm = (d: number) => ((d % 360) + 360) % 360;

/** Great-circle initial bearing from (lat, lng) to the Kaaba, 0–360° clockwise from true north. */
export function qiblaBearing(lat: number, lng: number) {
  const y = Math.sin(rad(KAABA.lng - lng));
  const x = Math.cos(rad(lat)) * Math.tan(rad(KAABA.lat)) - Math.sin(rad(lat)) * Math.cos(rad(KAABA.lng - lng));
  return norm((Math.atan2(y, x) * 180) / Math.PI);
}

/** Haversine distance to the Kaaba in whole km. */
export function distanceKm(lat: number, lng: number) {
  const a = Math.sin(rad(KAABA.lat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(rad(KAABA.lng - lng) / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Smallest absolute angle between two headings (0–180). */
export function angleDiff(a: number, b: number) {
  return Math.abs(norm(a - b + 180) - 180);
}

/** Move `prev` a fraction `k` of the way toward `next`, along the short way round the circle. */
export function smoothAngle(prev: number | null, next: number, k = 0.25) {
  if (prev == null) return norm(next);
  const d = norm(next - prev + 180) - 180;
  return norm(prev + d * k);
}

export type OrientationLike = {
  alpha: number | null;
  absolute?: boolean;
  webkitCompassHeading?: number;
};

/**
 * Compass heading (where the top of the phone points, clockwise from north) from an orientation event.
 * - iOS Safari: webkitCompassHeading.
 * - Android / Chrome: alpha of an absolute event (deviceorientationabsolute, or absolute=true).
 * - Old Android browsers with no absolute event: alpha of a plain event, but only when `allowRelative`.
 * `screenAngle` corrects for landscape screens (0, 90, 180, 270).
 */
export function headingFromOrientation(ev: OrientationLike, screenAngle = 0, allowRelative = false): number | null {
  if (typeof ev.webkitCompassHeading === "number" && !Number.isNaN(ev.webkitCompassHeading) && ev.webkitCompassHeading >= 0) {
    return norm(ev.webkitCompassHeading + screenAngle);
  }
  if (ev.alpha == null || Number.isNaN(ev.alpha)) return null;
  if (ev.absolute || allowRelative) return norm(360 - ev.alpha + screenAngle);
  return null;
}
