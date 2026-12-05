import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";

// Hindi is the default language. A key missing here silently shows English
// (the translator falls back), which is how the dues report headings
// ("Total Paid", "Member Name", …) appeared in English for Hindi users.
describe("Hindi dictionary", () => {
  it("has every key the English dictionary has", () => {
    const missing = Object.keys(en).filter((key) => !(key in hi));
    expect(missing).toEqual([]);
  });

  // A key written twice in one object literal keeps only the last value, so
  // the first one is dead text that looks like it is in use.
  it.each(["en", "hi", "ur"])("%s.ts has no key written twice", (locale) => {
    const source = readFileSync(`src/i18n/${locale}.ts`, "utf8");
    const keys = [...source.matchAll(/^ {2}([A-Za-z0-9_]+):/gm)].map((m) => m[1]);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    expect(dupes).toEqual([]);
  });
});
