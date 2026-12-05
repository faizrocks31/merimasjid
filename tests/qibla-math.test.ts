import { describe, expect, it } from "vitest";
import { angleDiff, distanceKm, headingFromOrientation, qiblaBearing, smoothAngle } from "@/modules/qibla/math";

describe("qibla math (offline)", () => {
  it("gives known Qibla bearings", () => {
    expect(qiblaBearing(28.6139, 77.209)).toBeCloseTo(266.4, 0); // Delhi
    expect(qiblaBearing(19.076, 72.8777)).toBeCloseTo(280.3, 0); // Mumbai
    expect(qiblaBearing(51.5074, -0.1278)).toBeCloseTo(119, 0); // London
  });
  it("distance Delhi→Makkah ≈ 3,830 km", () => {
    const d = distanceKm(28.6139, 77.209);
    expect(d).toBeGreaterThan(3800);
    expect(d).toBeLessThan(3870);
  });
  it("angleDiff wraps around north", () => {
    expect(angleDiff(359, 2)).toBe(3);
    expect(angleDiff(10, 190)).toBe(180);
  });
  it("smoothAngle takes the short way round", () => {
    expect(smoothAngle(null, 370)).toBe(10);
    expect(smoothAngle(350, 10, 0.5)).toBeCloseTo(0, 5);
  });
  it("reads heading from iOS, absolute Android and old relative events", () => {
    expect(headingFromOrientation({ alpha: 10, webkitCompassHeading: 90 })).toBe(90);
    expect(headingFromOrientation({ alpha: 90, absolute: true })).toBe(270);
    expect(headingFromOrientation({ alpha: 90, absolute: false })).toBeNull();
    expect(headingFromOrientation({ alpha: 90, absolute: false }, 0, true)).toBe(270);
    expect(headingFromOrientation({ alpha: 0, absolute: true }, 90)).toBe(90); // landscape
    expect(headingFromOrientation({ alpha: null, absolute: true })).toBeNull();
  });
});
