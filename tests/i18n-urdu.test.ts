import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { ur } from "@/i18n/ur";

// Guards against the Urdu dictionary being overwritten with English text
// again, which made the language switcher appear to do nothing for Urdu.
describe("Urdu dictionary", () => {
  it("has every key the English dictionary has", () => {
    const missing = Object.keys(en).filter((key) => !(key in ur));
    expect(missing).toEqual([]);
  });

  it("is written in Urdu script, not copied English", () => {
    const urduScript = /[؀-ۿ]/;
    const values = Object.values(ur) as string[];
    const urduCount = values.filter((value) => urduScript.test(value)).length;
    expect(urduCount / values.length).toBeGreaterThan(0.9);
  });
});
